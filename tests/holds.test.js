// The slot hold. Time is simulated by moving holdExpiresAt into the past.
import { test, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, startDb, stopDb, signUp } from './helpers.js';

const { Booking } = await import('../src/models/Booking.js');
const { Payment } = await import('../src/models/Payment.js');
const { expireHolds } = await import('../src/services/holds.js');
const { today, addDays } = await import('../src/utils/time.js');

const date = addDays(today(), 3);
let owner, turfId;
const answers = new Map(); // val_id -> what the fake validation API returns

mock.method(globalThis, 'fetch', async (url) => ({
  json: async () =>
    String(url).includes('validationserverAPI')
      ? answers.get(new URL(url).searchParams.get('val_id'))
      : { status: 'SUCCESS', GatewayPageURL: 'https://sslcz.test/pay' },
}));

before(async () => {
  await startDb();
  owner = await signUp('owner');
  const res = await owner.agent.post('/api/turfs').send({
    name: 'Hold Arena',
    sport: 'football',
    area: 'Banani',
    address: 'Road 11, Banani',
    pricePerHour: 700,
    openHour: 6,
    closeHour: 23,
  });
  turfId = res.body.turf._id;
});
after(stopDb);
beforeEach(() => Booking.deleteMany({}));

const book = (who, slot) => who.agent.post('/api/bookings').send({ turf: turfId, date, slot });
const release = (who, id) => who.agent.delete(`/api/bookings/${id}/hold`);
const init = (who, bookingId) => who.agent.post('/api/payments/init').send({ bookingId });
const lapse = (id) => Booking.updateOne({ _id: id }, { holdExpiresAt: new Date(Date.now() - 1) });
const status = async (id) => (await Booking.findById(id)).status;
const slotStatus = async (who, slot) => {
  const res = await who.agent.get(`/api/turfs/${turfId}/slots?date=${date}`);
  return res.body.slots.find((s) => s.slot === slot).status;
};

async function hold(who, slot) {
  const res = await book(who, slot);
  assert.equal(res.status, 201);
  return res.body.booking._id;
}

// Starts a payment and returns a function that fires a gateway callback for it.
async function pay(who, bookingId) {
  assert.equal((await init(who, bookingId)).status, 200);
  const { tranId, amount } = await Payment.findOne({ booking: bookingId }).sort({ createdAt: -1 });
  answers.set(tranId, { status: 'VALID', tran_id: tranId, amount, currency: 'BDT' });
  const send = (route) =>
    request(app).post(`/api/payments/${route}`).type('form').send({ tran_id: tranId, val_id: tranId });
  send.state = async () => [await status(bookingId), (await Payment.findOne({ tranId })).status];
  return send;
}

test('a hold lasts 10 minutes, shows as held and is hidden from the owner', async () => {
  const player = await signUp();
  const res = await book(player, 8);
  const left = new Date(res.body.booking.holdExpiresAt) - new Date(res.body.serverTime);
  assert.ok(left > 9.9 * 60000 && left <= 10 * 60000 + 100);
  assert.equal(await slotStatus(player, 8), 'held');
  assert.ok((await player.agent.get(`/api/bookings/${res.body.booking._id}`)).body.serverTime);
  assert.equal((await owner.agent.get('/api/bookings/owner')).body.total, 0);
  const other = await book(await signUp(), 8);
  assert.equal(other.body.message, 'Someone is holding this slot');
});

test('an expired hold that was not swept yet is free and can be taken', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const id = await hold(a, 9);
  await lapse(id);
  assert.equal(await slotStatus(b, 9), 'available');
  assert.equal(await status(id), 'held'); // reading does not write
  await hold(b, 9);
  assert.equal(await status(id), 'expired');
});

test('a new hold releases the previous one; a refused attempt keeps it', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const first = await hold(a, 10);
  await hold(b, 11);
  assert.equal((await book(a, 11)).status, 409);
  assert.equal(await status(first), 'held');
  await hold(a, 12);
  assert.equal(await status(first), 'cancelled');
});

test('parallel requests of one player leave exactly one hold', async () => {
  const player = await signUp();
  const results = await Promise.all([8, 9, 10, 11, 12].map((slot) => book(player, slot)));
  assert.ok(results.every((r) => [201, 409].includes(r.status)));
  assert.equal(await Booking.countDocuments({ player: player.user._id, status: 'held' }), 1);
});

test('release: own hold only, never a paid booking', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const id = await hold(a, 13);
  assert.equal((await release(b, id)).status, 403);
  assert.equal((await release(a, id)).body.released, true);
  assert.equal(await slotStatus(a, 13), 'available');

  const paid = await hold(a, 13);
  const callback = await pay(a, paid);
  await callback('success');
  const res = await release(a, paid);
  assert.deepEqual([res.status, res.body.released], [200, false]);
  assert.equal(await status(paid), 'paid');
});

test('payment cannot start after the hold expired', async () => {
  const player = await signUp();
  const id = await hold(player, 14);
  await lapse(id);
  const res = await init(player, id);
  assert.equal(res.status, 409);
  assert.equal(res.body.message, 'Your hold has expired, pick the slot again');
});

test('late payment is honoured while the slot is still free', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const id = await hold(a, 15);
  const callback = await pay(a, id);
  await lapse(id);
  await expireHolds();
  // Someone else tried the slot and let their hold lapse too: still free.
  await lapse(await hold(b, 15));
  const res = await callback('success');
  assert.match(res.headers.location, /\/payment\/success/);
  assert.deepEqual(await callback.state(), ['paid', 'paid']);
});

test('late payment for a slot somebody else holds becomes refund_due', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const id = await hold(a, 16);
  const callback = await pay(a, id);
  await lapse(id);
  const theirs = await hold(b, 16);
  const res = await callback('success');
  assert.equal(res.headers.location, `http://client.test/payment/refund?booking=${id}`);
  assert.deepEqual(await callback.state(), ['expired', 'refund_due']);
  assert.equal(await status(theirs), 'held');
});

test('success and IPN arriving together confirm once, also when late', async () => {
  const player = await signUp();
  for (const [slot, late] of [[17, false], [18, true]]) {
    const id = await hold(player, slot);
    const callback = await pay(player, id);
    if (late) await lapse(id);
    const [success, ipn] = await Promise.all([callback('success'), callback('ipn')]);
    assert.match(success.headers.location, /\/payment\/success/);
    assert.equal(ipn.status, 200);
    assert.deepEqual(await callback.state(), ['paid', 'paid']);
  }
});

test('the sweep marks only lapsed holds as expired', async () => {
  const [a, b] = [await signUp(), await signUp()];
  const old = await hold(a, 19);
  const live = await hold(b, 20);
  await lapse(old);
  await expireHolds();
  assert.deepEqual([await status(old), await status(live)], ['expired', 'held']);
});
