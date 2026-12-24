import { z } from 'zod';
import { objectId } from './common.js';

export const initBody = z.object({ bookingId: objectId });

// SSLCommerz posts many fields; we only read these two and trust neither of them.
export const callbackBody = z.object({
  tran_id: z.string().min(1).max(100),
  val_id: z.string().max(200).optional(),
});
