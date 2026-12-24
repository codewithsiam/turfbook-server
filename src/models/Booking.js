import mongoose from 'mongoose';

export const STATUSES = ['pending', 'paid', 'approved', 'completed', 'cancelled'];
// Every status except cancelled occupies its slot.
export const ACTIVE_STATUSES = ['pending', 'paid', 'approved', 'completed'];
export const HOLD_MINUTES = 15;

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
    status: { type: String, enum: STATUSES, default: 'pending' },
    expiresAt: Date, // only while pending
    payment: { type: ObjectId, ref: 'Payment' },
    rating: { type: Number, min: 1, max: 5 },
  },
  { timestamps: true },
);

// THE no-double-booking rule. MongoDB itself refuses a second active booking for the
// same turf + date + slot, even if two requests arrive at the same moment.
// Partial: cancelled bookings are left out of the index, so the slot can be reused.
bookingSchema.index(
  { turf: 1, date: 1, slot: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ACTIVE_STATUSES } } },
);

export const Booking = mongoose.model('Booking', bookingSchema);
