import cron from 'node-cron';
import { Booking } from '../models/Booking.js';

// Marks holds whose time is over as "expired", which takes them out of the unique index.
export function expireHolds(filter = {}) {
  return Booking.updateMany(
    { ...filter, status: 'held', holdExpiresAt: { $lte: new Date() } },
    { status: 'expired' },
  );
}

// Tidies up every minute. Correctness does not depend on it: every route that reads or
// writes a slot checks holdExpiresAt itself, so a sleeping server is still safe.
// (A TTL index alone would not do: it runs late, and it deletes instead of marking.)
export function startHoldSweeper() {
  return cron.schedule('* * * * *', () =>
    expireHolds().catch((err) => console.error('Hold sweep failed:', err.message)),
  );
}
