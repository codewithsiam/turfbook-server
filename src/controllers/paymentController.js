import { randomBytes } from 'node:crypto';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { createSession } from '../services/sslcommerz.js';
import { confirmPayment } from '../services/confirmPayment.js';
import { expireHolds } from '../services/holds.js';
import { paginate } from '../utils/paginate.js';
import { ApiError } from '../utils/ApiError.js';

export async function initPayment(req, res) {
  const { bookingId } = req.data.body;
  await expireHolds({ _id: bookingId });

  const booking = await Booking.findById(bookingId).populate('turf', 'name area');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (!booking.player.equals(req.user._id)) throw new ApiError(403, 'This is not your booking');
  if (booking.status !== 'held' || booking.holdExpiresAt <= new Date()) {
    throw new ApiError(409, 'Your hold has expired, pick the slot again');
  }

  // Our own random id: it is how we find this payment when SSLCommerz calls back.
  const tranId = `TB${Date.now()}${randomBytes(6).toString('hex')}`;
  const payment = await Payment.create({
    booking: booking._id,
    player: booking.player,
    owner: booking.owner,
    turf: booking.turf._id,
    amount: booking.price,
    tranId,
  });

  const callback = `${config.serverUrl}/api/payments`;
  const session = await createSession({
    total_amount: payment.amount,
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${callback}/success`,
    fail_url: `${callback}/fail`,
    cancel_url: `${callback}/cancel`,
    ipn_url: `${callback}/ipn`,
    cus_name: req.user.name,
    cus_email: req.user.email,
    // Required by the gateway, but we do not collect them.
    cus_add1: booking.turf.area,
    cus_city: 'Dhaka',
    cus_country: 'Bangladesh',
    cus_phone: '01700000000',
    shipping_method: 'NO',
    product_name: `${booking.turf.name} ${booking.date} ${booking.slot}:00`,
    product_category: 'Turf booking',
    product_profile: 'non-physical-goods',
  });

  if (session.status !== 'SUCCESS' || !session.GatewayPageURL) {
    console.error('SSLCommerz refused the session:', session.failedreason);
    await payment.updateOne({ status: 'failed' });
    throw new ApiError(502, 'Could not start the payment, try again');
  }
  res.json({ gatewayUrl: session.GatewayPageURL });
}

// The gateway sends the user's browser here with a form POST. We answer with a
// redirect (303 turns it into a GET) back to a page of the Next.js app.
function backToClient(res, result, payment) {
  const query = payment ? `?booking=${payment.booking}` : '';
  res.redirect(303, `${config.clientUrl}/payment/${result}${query}`);
}

export async function paymentSuccess(req, res) {
  const { tran_id: tranId, val_id: valId } = req.data.body;
  let payment = null;
  try {
    payment = await confirmPayment(tranId, valId);
  } catch (err) {
    // The user must still land on a page; the IPN can confirm the payment later.
    console.error('Payment validation error:', err.message);
  }
  if (payment?.status === 'paid') return backToClient(res, 'success', payment);
  // We got the money but could not give the slot.
  if (payment?.status === 'refund_due') return backToClient(res, 'refund', payment);
  backToClient(res, 'fail', payment ?? (await Payment.findOne({ tranId })));
}

// Server-to-server notification: works even if the user closed the browser.
export async function paymentIpn(req, res) {
  const { tran_id: tranId, val_id: valId } = req.data.body;
  const payment = await confirmPayment(tranId, valId);
  if (!payment) return res.status(400).json({ message: 'Payment not validated' });
  res.json({ message: 'OK' });
}

// fail and cancel only mark an unfinished payment. The hold stays, so the player can
// try again until it expires.
const closePayment = (status, page) => async (req, res) => {
  const { tran_id: tranId } = req.data.body;
  await Payment.updateOne(
    { tranId, status: { $in: ['initiated', 'failed', 'cancelled'] } },
    { status },
  );
  backToClient(res, page, await Payment.findOne({ tranId }));
};

export const paymentFail = closePayment('failed', 'fail');
export const paymentCancel = closePayment('cancelled', 'cancel');

export const PAYMENT_POPULATE = [
  { path: 'booking', select: 'date slot status' },
  { path: 'turf', select: 'name area' },
  { path: 'player', select: 'name email' },
];

export async function listPayments(res, scope, { status, ...page }) {
  const filter = { ...scope, ...(status && { status }) };
  res.json(await paginate(Payment, filter, page, { populate: PAYMENT_POPULATE }));
}

export const myPayments = (req, res) =>
  listPayments(res, { player: req.user._id }, req.data.query);

export const ownerPayments = (req, res) =>
  listPayments(res, { owner: req.user._id }, req.data.query);
