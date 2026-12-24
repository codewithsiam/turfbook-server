import { Booking } from '../models/Booking.js';

// An unpaid booking holds its slot for 15 minutes. There is no background job:
// we release expired holds just before we read or create bookings.
export async function releaseExpiredHolds(filter = {}) {
  await Booking.updateMany(
    { ...filter, status: 'pending', expiresAt: { $lte: new Date() } },
    { status: 'cancelled', $unset: { expiresAt: 1 } },
  );
}
