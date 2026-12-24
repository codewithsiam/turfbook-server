// Entry point on Vercel. There is no long-running server there: Vercel calls this
// function for each request. (Locally and on Render, src/index.js is used instead.)
// The cron sweeper does not run here, which is safe: every route checks holdExpiresAt.
const REQUIRED = ['MONGODB_URI', 'JWT_SECRET'];

// Kept between requests while the function is warm, so we connect only once.
let starting;

async function start() {
  // Imported here, not at the top, so a startup error can be reported below.
  const [{ app }, { config }, { connectDB }] = await Promise.all([
    import('../src/app.js'),
    import('../src/config/env.js'),
    import('../src/config/db.js'),
  ]);
  await connectDB(config.mongoUri);
  return app;
}

function unavailable(res, message) {
  res.statusCode = 503;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ message }));
}

export default async function handler(req, res) {
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) {
    return unavailable(res, `Missing environment variables: ${missing.join(', ')}`);
  }
  try {
    starting ??= start();
    const app = await starting;
    return app(req, res);
  } catch (err) {
    starting = undefined; // try again on the next request
    console.error('Startup failed:', err.message);
    return unavailable(res, 'Database is not available');
  }
}
