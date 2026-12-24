import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { validatePayment } from './sslcommerz.js';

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

  // Atomic claim: only a booking that is still pending can become paid.
  const claimed = await Booking.findOneAndUpdate(
    { _id: payment.booking, status: 'pending' },
    { status: 'paid', payment: payment._id, $unset: { expiresAt: 1 } },
    { returnDocument: 'after' },
  );
  const booking = claimed ?? (await Booking.findById(payment.booking));

  // If the claim failed, the twin request may have done it with this same payment.
  // Otherwise the hold was lost (cancelled, expired or paid twice): refund the money.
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
