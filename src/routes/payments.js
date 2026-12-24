import { Router } from 'express';
import * as payments from '../controllers/paymentController.js';
import { verifyToken, verifyPlayer } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { initBody } from '../validators/payment.js';

export const paymentRoutes = Router();

paymentRoutes.post(
  '/init',
  verifyToken,
  verifyPlayer,
  validate({ body: initBody }),
  payments.initPayment,
);
