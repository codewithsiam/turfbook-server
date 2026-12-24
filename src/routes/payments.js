import express, { Router } from 'express';
import * as payments from '../controllers/paymentController.js';
import { verifyToken, verifyPlayer } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { initBody, callbackBody } from '../validators/payment.js';

export const paymentRoutes = Router();

paymentRoutes.post(
  '/init',
  verifyToken,
  verifyPlayer,
  validate({ body: initBody }),
  payments.initPayment,
);

// Public: SSLCommerz cannot send our cookie. Safety comes from validating with them.
// Only these routes accept form posts; the rest of the API takes JSON only.
const callback = [express.urlencoded({ extended: false }), validate({ body: callbackBody })];

paymentRoutes.post('/success', callback, payments.paymentSuccess);
paymentRoutes.post('/fail', callback, payments.paymentFail);
paymentRoutes.post('/cancel', callback, payments.paymentCancel);
paymentRoutes.post('/ipn', callback, payments.paymentIpn);
