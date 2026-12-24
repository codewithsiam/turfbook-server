import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, signUp } from './helpers.js';

const { Booking } = await import('../src/models/Booking.js');
const { Turf } = await import('../src/models/Turf.js');
const { today, addDays } = await import('../src/utils/time.js');

const tomorrow = addDays(today(), 1);
let owner, player, turfId;

const book = (who, slot, date = tomorrow) =>
  who.agent.post('/api/bookings').send({ turf: turfId, date, slot });

before(async () => {
  await startDb();
  owner = await signUp('owner');
  player = await signUp('player');
  const res = await owner.agent.post('/api/turfs').send({
    name: 'Night Arena',
    sport: 'football',
    area: 'Banani',
    address: 'Road 11, Banani',
    pricePerHour: 1200,
    openHour: 6,
    closeHour: 23,
  });
  turfId = res.body.turf._id;
});
after(stopDb);

test('10 parallel requests for one slot: exactly one wins', async () => {
  const players = await Promise.all(Array.from({ length: 10 }, () => signUp('player')));
  const results = await Promise.all(players.map((p) => book(p, 10)));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, ...Array(9).fill(409)]);
  assert.equal(await Booking.countDocuments({ turf: turfId, date: tomorrow, slot: 10 }), 1);
});

test('price comes from the database; past, closed and far-future slots are rejected', async () => {
  const ok = await player.agent
    .post('/api/bookings')
    .send({ turf: turfId, date: tomorrow, slot: 11, price: 1 });
  assert.equal(ok.body.booking.price, 1200);
  assert.equal((await book(player, 10, addDays(today(), -1))).status, 400);
  assert.equal((await book(player, 3)).status, 400);
  assert.equal((await book(player, 10, addDays(today(), 31))).status, 400);
  assert.equal((await book(player, 10, '2026-02-30')).status, 400);
  assert.equal((await book(owner, 12)).status, 403);
});

test('cancelled and expired holds free the slot', async () => {
  const first = await book(player, 12);
  const id = first.body.booking._id;
  assert.equal((await player.agent.delete(`/api/bookings/${id}/hold`)).status, 200);
  const second = await book(player, 12);
  assert.equal(second.status, 201);

  await Booking.updateOne({ _id: second.body.booking._id }, { holdExpiresAt: new Date(Date.now() - 1) });
  const slots = await player.agent.get(`/api/turfs/${turfId}/slots?date=${tomorrow}`);
  assert.equal(slots.body.slots.find((s) => s.slot === 12).status, 'available');
});

test('a player cannot release someone else\'s hold or a paid booking', async () => {
  const { body } = await book(player, 13);
  const url = `/api/bookings/${body.booking._id}`;
  const stranger = await signUp('player');
  assert.equal((await stranger.agent.delete(`${url}/hold`)).status, 403);
  assert.equal((await stranger.agent.get(url)).status, 403);
  await Booking.updateOne({ _id: body.booking._id }, { status: 'paid' });
  assert.equal((await player.agent.delete(`${url}/hold`)).body.released, false);
  assert.equal((await Booking.findById(body.booking._id)).status, 'paid');
});

test('status transitions follow the rules and only the turf owner can do them', async () => {
  const { body } = await book(player, 14);
  const id = body.booking._id;
  const act = (who, action) => who.agent.patch(`/api/bookings/${id}/status`).send({ action });

  assert.equal((await act(owner, 'approve')).status, 409); // not paid yet
  await Booking.updateOne({ _id: id }, { status: 'paid' });
  assert.equal((await act(await signUp('owner'), 'approve')).status, 403);
  assert.equal((await act(owner, 'complete')).status, 409);
  assert.equal((await act(owner, 'approve')).body.booking.status, 'approved');
  assert.equal((await act(owner, 'complete')).body.booking.status, 'completed');
  assert.equal((await act(owner, 'decline')).status, 409);

  const rate = () => player.agent.patch(`/api/bookings/${id}/rate`).send({ rating: 4 });
  assert.equal((await rate()).status, 200);
  assert.equal((await rate()).status, 409);
  assert.equal((await Turf.findById(turfId)).rating, 4);

  const history = await player.agent.get('/api/bookings/mine?group=history&status=');
  assert.ok(history.body.items.some((b) => b._id === id && b.turf.name === 'Night Arena'));
  assert.equal((await owner.agent.delete(`/api/turfs/${turfId}`)).status, 409);
});
