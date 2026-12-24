import { Booking } from '../models/Booking.js';
import { Turf } from '../models/Turf.js';

// Recalculated from the bookings themselves, so it can never drift out of sync.
export async function updateTurfRating(turfId) {
  const [result] = await Booking.aggregate([
    { $match: { turf: turfId, status: 'completed', rating: { $exists: true } } },
    { $group: { _id: null, rating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } },
  ]);
  await Turf.updateOne(
    { _id: turfId },
    { rating: Math.round((result?.rating ?? 0) * 10) / 10, ratingCount: result?.ratingCount ?? 0 },
  );
}
