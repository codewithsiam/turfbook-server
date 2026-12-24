import { z } from 'zod';
import { dateString } from './turf.js';
import { objectId, pageQuery } from './common.js';
import { STATUSES } from '../models/Booking.js';

export const createBookingBody = z.object({
  turf: objectId,
  date: dateString,
  slot: z.number().int().min(0).max(23),
});

export const bookingListQuery = pageQuery.extend({
  status: z.enum(STATUSES).optional(),
  group: z.enum(['active', 'history']).optional(),
});

export const statusBody = z.object({ action: z.enum(['approve', 'decline', 'complete']) });

export const rateBody = z.object({ rating: z.number().int().min(1).max(5) });
