import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { validatePayment } from './sslcommerz.js';
import { expireHolds } from './holds.js';
import { isPastSlot } from '../utils/time.js';

// Payments in these states are finished; a repeated callback must not change them.
const FINAL = ['paid', 'refund_due'];

// Does the gateway's answer describe OUR payment, for the right money?
function matches(result, payment) {
  return (
    ['VALID', 'VALIDATED'].includes(result.status) &&
    result.tran_id === payment.tranId &&
    Number(result.amount) === payment.amount &&
    (result.currency_type || result.currency) === 'BDT'
  );
}

// Turns the booking into "paid" if it can still have the slot.
async function claimBooking(payment) {
  const booking = await Booking.findById(payment.booking);
  if (!booking) return null;
  const { turf, date, slot } = booking;
  // Someone else's lapsed hold must not block us.
  await expireHolds({ turf, date, slot });

  // A late payment is honoured while the slot is free, but not after it has started.
  const statuses = isPastSlot(date, slot)
    ? { status: 'held', holdExpiresAt: { $gt: new Date() } }
    : { status: { $in: ['held', 'expired'] } };
  try {
    // Atomic claim: the status is part of the filter.
    return await Booking.findOneAndUpdate(
      { _id: booking._id, ...statuses },
      { status: 'paid', payment: payment._id, $unset: { holdExpiresAt: 1 } },
      { returnDocument: 'after' },
    );
  } catch (err) {
    // Expired hold, and the unique index says somebody else has the slot now.
    if (err.code === 11000) return null;
    throw err;
  }
}

// Shared by the success redirect and the IPN, which often arrive at the same time.
// Returns the payment if it is genuine, otherwise null.
export async function confirmPayment(tranId, valId) {
  const payment = await Payment.findOne({ tranId });
  if (!payment) return null;
  if (FINAL.includes(payment.status)) return payment;
  if (!valId) return null;

  // Never trust the callback itself (anyone can POST it): ask SSLCommerz.
  const result = await validatePayment(valId);
  if (!matches(result, payment)) return null;

  const claimed = await claimBooking(payment);
  const booking = claimed ?? (await Booking.findById(payment.booking));

  // If the claim failed, the twin request may have done it with this same payment.
  // Otherwise the slot was lost (released, taken, started or paid twice): refund the money.
  const ours = booking?.payment?.equals(payment._id) && booking.status !== 'cancelled';

  await Payment.updateOne(
    { _id: payment._id, status: { $nin: FINAL } },
    {
      status: ours ? 'paid' : 'refund_due',
      valId,
      method: result.card_type,
      paidAt: new Date(),
    },
  );
  return Payment.findById(payment._id);
}
