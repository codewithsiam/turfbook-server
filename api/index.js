// Entry point on Vercel. There is no long-running server there: Vercel calls this
// function for each request. (Locally and on Render, src/index.js is used instead.)
// The cron sweeper does not run here, which is safe: every route checks holdExpiresAt.
import { app } from '../src/app.js';
import { config } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';

// Kept between requests while the function is warm, so we connect only once.
let connection;

export default async function handler(req, res) {
  try {
    connection ??= connectDB(config.mongoUri);
    await connection;
  } catch (err) {
    connection = undefined; // try again on the next request
    console.error('Database connection failed:', err.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ message: 'Database is not available' }));
  }
  return app(req, res);
}
