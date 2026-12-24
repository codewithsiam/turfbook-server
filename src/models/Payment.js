import mongoose from 'mongoose';

export const PAYMENT_STATUSES = ['initiated', 'paid', 'failed', 'cancelled', 'refund_due'];

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema(
  {
    booking: { type: ObjectId, ref: 'Booking', required: true },
    player: { type: ObjectId, ref: 'User', required: true, index: true },
    owner: { type: ObjectId, ref: 'User', required: true, index: true },
    turf: { type: ObjectId, ref: 'Turf', required: true },
    amount: { type: Number, required: true },
    tranId: { type: String, required: true, unique: true },
    valId: String, // SSLCommerz validation id
    method: String, // e.g. "BKASH-BKash"
    status: { type: String, enum: PAYMENT_STATUSES, default: 'initiated' },
    paidAt: Date,
  },
  { timestamps: true },
);

export const Payment = mongoose.model('Payment', paymentSchema);
