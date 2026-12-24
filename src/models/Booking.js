import mongoose from 'mongoose';

// held -> paid -> approved -> completed, or held -> expired / cancelled.
export const STATUSES = ['held', 'paid', 'approved', 'completed', 'cancelled', 'expired'];
// These statuses occupy the slot. A "held" one only until holdExpiresAt.
export const ACTIVE_STATUSES = ['held', 'paid', 'approved', 'completed'];

const { ObjectId } = mongoose.Schema.Types;

const bookingSchema = new mongoose.Schema(
  {
    player: { type: ObjectId, ref: 'User', required: true, index: true },
    // Copied from the turf so owner queries and ownership checks need no join.
    owner: { type: ObjectId, ref: 'User', required: true, index: true },
    turf: { type: ObjectId, ref: 'Turf', required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD", Dhaka
    slot: { type: Number, required: true, min: 0, max: 23 }, // start hour
    price: { type: Number, required: true }, // snapshot at booking time
    status: { type: String, enum: STATUSES, default: 'held' },
    holdExpiresAt: Date, // when an unpaid hold stops counting
    payment: { type: ObjectId, ref: 'Payment' },
    rating: { type: Number, min: 1, max: 5 },
  },
  { timestamps: true },
);

// THE no-double-booking rule. MongoDB itself refuses a second active booking for the
// same turf + date + slot, even if two requests arrive at the same moment.
// Partial: cancelled and expired bookings are left out, so the slot can be reused.
// The index cannot say "held AND not yet expired": a partial filter is fixed, it cannot
// use the current time. So stale holds are marked "expired" in code before every insert.
bookingSchema.index(
  { turf: 1, date: 1, slot: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ACTIVE_STATUSES } } },
);

// One live hold per player, even when two of their requests arrive together.
bookingSchema.index(
  { player: 1 },
  { name: 'one_hold_per_player', unique: true, partialFilterExpression: { status: 'held' } },
);

export const Booking = mongoose.model('Booking', bookingSchema);
