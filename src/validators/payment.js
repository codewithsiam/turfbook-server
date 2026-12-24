import { z } from 'zod';
import { objectId, pageQuery } from './common.js';
import { PAYMENT_STATUSES } from '../models/Payment.js';

export const initBody = z.object({ bookingId: objectId });

// SSLCommerz posts many fields; we only read these two and trust neither of them.
export const callbackBody = z.object({
  tran_id: z.string().min(1).max(100),
  val_id: z.string().max(200).optional(),
});

export const paymentListQuery = pageQuery.extend({ status: z.enum(PAYMENT_STATUSES).optional() });
