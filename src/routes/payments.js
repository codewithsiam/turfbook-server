import express, { Router } from 'express';
import * as payments from '../controllers/paymentController.js';
import { verifyToken, verifyPlayer, verifyOwner } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { initBody, callbackBody, paymentListQuery } from '../validators/payment.js';

export const paymentRoutes = Router();

paymentRoutes.post(
  '/init',
  verifyToken,
  verifyPlayer,
  validate({ body: initBody }),
  payments.initPayment,
);

const list = validate({ query: paymentListQuery });
paymentRoutes.get('/mine', verifyToken, verifyPlayer, list, payments.myPayments);
paymentRoutes.get('/owner', verifyToken, verifyOwner, list, payments.ownerPayments);

// Public: SSLCommerz cannot send our cookie. Safety comes from validating with them.
// Only these routes accept form posts; the rest of the API takes JSON only.
const callback = [express.urlencoded({ extended: false }), validate({ body: callbackBody })];

paymentRoutes.post('/success', callback, payments.paymentSuccess);
paymentRoutes.post('/fail', callback, payments.paymentFail);
paymentRoutes.post('/cancel', callback, payments.paymentCancel);
paymentRoutes.post('/ipn', callback, payments.paymentIpn);
