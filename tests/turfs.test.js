import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, startDb, stopDb, signUp } from './helpers.js';

let owner;

const turf = (extra) => ({
  name: 'Green Field',
  sport: 'football',
  area: 'Mirpur',
  address: 'Road 1, Mirpur 10',
  pricePerHour: 1000,
  openHour: 8,
  closeHour: 22,
  ...extra,
});

before(async () => {
  await startDb();
  owner = await signUp('owner');
  for (const extra of [
    { name: 'Alpha Arena', pricePerHour: 1500 },
    { name: 'Beta Court', sport: 'badminton', area: 'Uttara', pricePerHour: 500 },
    { name: 'Gamma (Pro) Ground', pricePerHour: 2500 },
  ]) {
    const res = await owner.agent.post('/api/turfs').send(turf(extra));
    assert.equal(res.status, 201);
  }
});
after(stopDb);

const names = (res) => res.body.items.map((t) => t.name);

test('search, filter, sort and paginate happen on the server', async () => {
  const cheap = await request(app).get('/api/turfs?sort=price_asc&limit=2&search=&area=');
  assert.deepEqual(names(cheap), ['Beta Court', 'Alpha Arena']);
  assert.equal(cheap.body.total, 3);
  assert.equal(cheap.body.pages, 2);
  const page2 = await request(app).get('/api/turfs?sort=price_asc&limit=2&page=2');
  assert.deepEqual(names(page2), ['Gamma (Pro) Ground']);

  const filtered = await request(app).get('/api/turfs?area=Mirpur&minPrice=2000&maxPrice=3000');
  assert.deepEqual(names(filtered), ['Gamma (Pro) Ground']);
  // Regex characters are searched literally.
  assert.deepEqual(names(await request(app).get('/api/turfs?search=(pro)')), ['Gamma (Pro) Ground']);
  assert.equal((await request(app).get('/api/turfs?search=.*')).body.total, 0);
  assert.equal((await request(app).get('/api/turfs?sort=hack')).status, 400);
  assert.equal((await request(app).get('/api/turfs/not-an-id')).status, 400);

  const meta = await request(app).get('/api/turfs/meta');
  assert.deepEqual(meta.body, { areas: ['Mirpur', 'Uttara'], sports: ['badminton', 'football'] });
});

test('wrong role is blocked and an owner cannot touch another owner\'s turf', async () => {
  const player = await signUp('player');
  assert.equal((await player.agent.post('/api/turfs').send(turf())).status, 403);

  const [first] = (await owner.agent.get('/api/turfs/mine')).body.items;
  const other = await signUp('owner');
  const edit = await other.agent.patch(`/api/turfs/${first._id}`).send({ pricePerHour: 10 });
  assert.equal(edit.status, 403);
  assert.equal((await other.agent.delete(`/api/turfs/${first._id}`)).status, 403);
});

test('hidden turf disappears publicly; bad hours rejected; unused turf can be deleted', async () => {
  const created = await owner.agent.post('/api/turfs').send(turf({ name: 'Temp Turf' }));
  const url = `/api/turfs/${created.body.turf._id}`;
  assert.equal((await owner.agent.patch(url).send({ closeHour: 5 })).status, 400);
  assert.equal((await owner.agent.patch(url).send({ isActive: false })).status, 200);
  assert.equal((await request(app).get(url)).status, 404);
  assert.equal((await owner.agent.get(url)).status, 200);
  assert.equal((await owner.agent.delete(url)).status, 200);
});
