import { randomBytes } from 'node:crypto';
import { config } from '../config/env.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { createSession } from '../services/sslcommerz.js';
import { releaseExpiredHolds } from '../services/holds.js';
import { ApiError } from '../utils/ApiError.js';

export async function initPayment(req, res) {
  const { bookingId } = req.data.body;
  await releaseExpiredHolds({ _id: bookingId });

  const booking = await Booking.findById(bookingId).populate('turf', 'name area');
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (!booking.player.equals(req.user._id)) throw new ApiError(403, 'This is not your booking');
  if (booking.status !== 'pending') {
    throw new ApiError(409, 'This booking can no longer be paid for');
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
