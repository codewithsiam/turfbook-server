import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, signUp } from './helpers.js';

const { User } = await import('../src/models/User.js');
const { lastMonths } = await import('../src/services/monthlyChart.js');

let admin, owner, player;

before(async () => {
  await startDb();
  owner = await signUp('owner');
  player = await signUp('player');
  admin = await signUp('player');
  // There is no API to become admin; it is set directly in the database.
  await User.updateOne({ _id: admin.user._id }, { role: 'admin' });
});
after(stopDb);

test('only an admin reaches admin routes', async () => {
  for (const who of [player, owner]) {
    assert.equal((await who.agent.get('/api/admin/users')).status, 403);
    assert.equal((await who.agent.get('/api/stats/admin')).status, 403);
  }
  const res = await admin.agent.get('/api/admin/users?role=owner&search=');
  assert.equal(res.status, 200);
  assert.equal(res.body.total, 1);
  assert.equal(res.body.items[0].passwordHash, undefined);
});

test('role change and block apply to the existing cookie immediately', async () => {
  const url = `/api/admin/users/${player.user._id}`;
  await admin.agent.patch(url).send({ role: 'owner' });
  assert.equal((await player.agent.get('/api/stats/owner')).status, 200);
  await admin.agent.patch(url).send({ isBlocked: true });
  assert.equal((await player.agent.get('/api/auth/me')).status, 403);
});

test('admin cannot change their own account', async () => {
  const res = await admin.agent
    .patch(`/api/admin/users/${admin.user._id}`)
    .send({ isBlocked: true });
  assert.equal(res.status, 400);
});

test('stats return counts and a 6 month chart', async () => {
  const res = await admin.agent.get('/api/stats/admin');
  assert.equal(res.body.totalUsers, 3);
  assert.equal(res.body.totalRevenue, 0);
  assert.equal(res.body.chart.length, 6);
  assert.deepEqual(
    lastMonths(3, '2026-01-15').map((m) => m.key),
    ['2025-11', '2025-12', '2026-01'],
  );
});
