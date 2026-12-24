import 'dotenv/config';

// Read every setting in one place so the rest of the code never touches process.env.
const env = process.env;

// Fail at startup: without a secret nobody could be authenticated safely.
if (!env.JWT_SECRET) throw new Error('JWT_SECRET is missing. See .env.example');

export const config = {
  port: Number(env.PORT) || 5000,
  isProd: env.NODE_ENV === 'production',
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/turfbook',
  jwtSecret: env.JWT_SECRET,
  clientUrl: (env.CLIENT_URL || 'http://localhost:3000').replace(/\/$/, ''),
  // On Vercel the public address is known, so SERVER_URL may be left out there.
  serverUrl: (
    env.SERVER_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
    'http://localhost:5000'
  ).replace(/\/$/, ''),
  // How long a player keeps a slot while paying.
  holdMinutes: Number(env.HOLD_MINUTES) || 10,
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  sslcz: {
    storeId: env.SSLCZ_STORE_ID || '',
    storePassword: env.SSLCZ_STORE_PASSWORD || '',
    baseUrl: env.SSLCZ_BASE_URL || 'https://sandbox.sslcommerz.com',
  },
};
