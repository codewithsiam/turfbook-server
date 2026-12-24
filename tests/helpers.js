// Shared test setup: an in-memory MongoDB and small factories.
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://client.test';
process.env.SERVER_URL = 'http://server.test';
process.env.SSLCZ_STORE_ID = 'teststore';
process.env.SSLCZ_STORE_PASSWORD = 'testpass';
process.env.SSLCZ_BASE_URL = 'https://sslcz.test';
process.env.MONGOMS_VERSION ??= '8.0.4';

// Imported after the env is set, because config reads it on import.
export const { app } = await import('../src/app.js');
const { connectDB } = await import('../src/config/db.js');

let mongo;

export async function startDb() {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri());
}

export async function stopDb() {
  await mongoose.disconnect();
  await mongo.stop();
}

let counter = 0;

// Returns a supertest agent that keeps the auth cookie, like a browser.
export async function signUp(role = 'player') {
  const agent = request.agent(app);
  const email = `${role}${++counter}@test.local`;
  const res = await agent
    .post('/api/auth/register')
    .send({ name: `Test ${role}`, email, password: 'secret123', role });
  return { agent, email, user: res.body.user };
}
