import { z } from 'zod';
import { SPORTS } from '../models/Turf.js';
import { pageQuery } from './common.js';

const price = z.coerce.number().min(0).max(100000);

export const listTurfsQuery = pageQuery.extend({
  limit: z.coerce.number().int().min(1).max(100).default(9),
  search: z.string().trim().max(60).optional(),
  area: z.string().trim().max(60).optional(),
  sport: z.enum(SPORTS).optional(),
  minPrice: price.optional(),
  maxPrice: price.optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'rating']).default('newest'),
});

// A real calendar date: "2026-02-30" is refused.
export const dateString = z.iso.date('Use a date like 2026-01-31');

export const slotsQuery = z.object({ date: dateString });
