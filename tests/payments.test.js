import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, startDb, stopDb, signUp } from './helpers.js';

const { Booking } = await import('../src/models/Booking.js');
const { Payment } = await import('../src/models/Payment.js');
const { today, addDays } = await import('../src/utils/time.js');

let player, owner, turfId;
let slot = 8;
let gatewayAnswer = {}; // what the fake validation API returns

// Replace fetch so tests never call the real SSLCommerz.
mock.method(globalThis, 'fetch', async (url) => ({
  json: async () =>
    String(url).includes('validationserverAPI')
      ? gatewayAnswer
      : { status: 'SUCCESS', GatewayPageURL: 'https://sslcz.test/pay' },
}));

before(async () => {
  await startDb();
  owner = await signUp('owner');
  player = await signUp('player');
  const res = await owner.agent.post('/api/turfs').send({
    name: 'Pay Arena',
    sport: 'cricket',
    area: 'Badda',
    address: 'Middle Badda, Dhaka',
    pricePerHour: 900,
    openHour: 6,
    closeHour: 23,
  });
  turfId = res.body.turf._id;
});
after(stopDb);

async function startPayment() {
  const booking = await player.agent
    .post('/api/bookings')
    .send({ turf: turfId, date: addDays(today(), 2), slot: slot++ });
  const bookingId = booking.body.booking._id;
  const res = await player.agent.post('/api/payments/init').send({ bookingId });
  assert.equal(res.body.gatewayUrl, 'https://sslcz.test/pay');
  const { tranId } = await Payment.findOne({ booking: bookingId });
  gatewayAnswer = { status: 'VALID', tran_id: tranId, amount: '900.00', currency: 'BDT' };
  return { bookingId, tranId };
}

const callback = (route, tranId) =>
  request(app).post(`/api/payments/${route}`).type('form').send({ tran_id: tranId, val_id: 'V1' });

const state = async ({ bookingId, tranId }) => [
  (await Booking.findById(bookingId)).status,
  (await Payment.findOne({ tranId })).status,
];

test('valid payment marks the booking paid, repeats change nothing', async () => {
  const p = await startPayment();
  const [success, ipn] = await Promise.all([callback('success', p.tranId), callback('ipn', p.tranId)]);
  assert.equal(success.status, 303);
  assert.equal(success.headers.location, `http://client.test/payment/success?booking=${p.bookingId}`);
  assert.equal(ipn.status, 200);
  assert.deepEqual(await state(p), ['paid', 'paid']);

  await callback('ipn', p.tranId);
  await callback('fail', p.tranId);
  assert.deepEqual(await state(p), ['paid', 'paid']);

  const list = await player.agent.get('/api/payments/mine?status=paid');
  assert.equal(list.body.total, 1);
  assert.equal(list.body.items[0].turf.name, 'Pay Arena');

  // Owner declines a paid booking: the money must be returned.
  await owner.agent.patch(`/api/bookings/${p.bookingId}/status`).send({ action: 'decline' });
  assert.deepEqual(await state(p), ['cancelled', 'refund_due']);
});

test('wrong amount, currency or transaction id is not accepted', async () => {
  const p = await startPayment();
  const good = gatewayAnswer;
  for (const bad of [{ amount: '10.00' }, { currency: 'USD' }, { tran_id: 'other' }, { status: 'FAILED' }]) {
    gatewayAnswer = { ...good, ...bad };
    const res = await callback('success', p.tranId);
    assert.match(res.headers.location, /\/payment\/fail/);
  }
  assert.deepEqual(await state(p), ['pending', 'initiated']);
});

test('fail and cancel keep the booking pending so the player can retry', async () => {
  const p = await startPayment();
  const res = await callback('cancel', p.tranId);
  assert.match(res.headers.location, /\/payment\/cancel\?booking=/);
  assert.deepEqual(await state(p), ['pending', 'cancelled']);
  await callback('fail', p.tranId);
  assert.deepEqual(await state(p), ['pending', 'failed']);
});

test('money arriving for a cancelled booking becomes refund_due', async () => {
  const p = await startPayment();
  await player.agent.patch(`/api/bookings/${p.bookingId}/cancel`);
  const res = await callback('success', p.tranId);
  assert.match(res.headers.location, /\/payment\/fail/);
  assert.deepEqual(await state(p), ['cancelled', 'refund_due']);
});

test('only the booking\'s own player can start a payment', async () => {
  const p = await startPayment();
  const stranger = await signUp('player');
  const res = await stranger.agent.post('/api/payments/init').send({ bookingId: p.bookingId });
  assert.equal(res.status, 403);
});
