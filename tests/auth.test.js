import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { OAuth2Client } from 'google-auth-library';
import { app, startDb, stopDb, signUp } from './helpers.js';

const { config } = await import('../src/config/env.js');
const { User } = await import('../src/models/User.js');

before(startDb);
after(stopDb);

test('register sets an httpOnly cookie and /me returns the user', async () => {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ name: 'Rafi', email: 'Rafi@Test.local', password: 'secret123', role: 'owner' });
  assert.equal(res.status, 201);
  assert.match(res.headers['set-cookie'][0], /token=.+HttpOnly/);
  assert.equal(res.body.user.passwordHash, undefined);

  const me = await agent.get('/api/auth/me');
  assert.equal(me.body.user.email, 'rafi@test.local');
  assert.equal(me.body.user.role, 'owner');
});

test('nobody can register as admin', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Bad', email: 'bad@test.local', password: 'secret123', role: 'admin' });
  assert.equal(res.status, 400);
  assert.ok(res.body.errors.role);
  assert.equal(await User.countDocuments({ email: 'bad@test.local' }), 0);
});

test('duplicate email, wrong password and injection attempts are rejected', async () => {
  const { email } = await signUp();
  const dup = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Again', email, password: 'secret123' });
  assert.equal(dup.status, 409);

  const wrong = await request(app).post('/api/auth/login').send({ email, password: 'nope' });
  assert.equal(wrong.status, 401);

  const inject = await request(app)
    .post('/api/auth/login')
    .send({ email: { $ne: null }, password: 'secret123' });
  assert.equal(inject.status, 400);
});

test('missing or forged token gives 401, blocked user gets 403', async () => {
  assert.equal((await request(app).get('/api/auth/me')).status, 401);
  const forged = await request(app).get('/api/auth/me').set('Cookie', 'token=abc.def.ghi');
  assert.equal(forged.status, 401);

  const { agent, user } = await signUp();
  await User.updateOne({ _id: user._id }, { isBlocked: true });
  assert.equal((await agent.get('/api/auth/me')).status, 403);
});

test('Google login: 503 when unconfigured, creates a user, never takes over a password account', async () => {
  config.googleClientId = '';
  const off = await request(app).post('/api/auth/google').send({ credential: 'x' });
  assert.equal(off.status, 503);

  config.googleClientId = 'client-id';
  const { email } = await signUp();
  let googleEmail = 'new@gmail.test';
  mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
    getPayload: () => ({ sub: 'g-1', email: googleEmail, email_verified: true, name: 'G User' }),
  }));
  const ok = await request(app).post('/api/auth/google').send({ credential: 'x', role: 'owner' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.role, 'owner');

  googleEmail = email;
  const taken = await request(app).post('/api/auth/google').send({ credential: 'x' });
  assert.equal(taken.status, 409);
});
