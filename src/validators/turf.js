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

const turfFields = z.object({
  name: z.string().trim().min(3, 'Name is too short').max(80),
  sport: z.enum(SPORTS, 'Choose a sport'),
  area: z.string().trim().min(2, 'Area is required').max(60),
  address: z.string().trim().min(5, 'Address is too short').max(200),
  description: z.string().trim().max(1000),
  pricePerHour: z.number().int().min(10, 'Minimum price is 10 taka').max(100000),
  // Only http(s) links: blocks "javascript:" URLs.
  image: z.union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Enter a valid URL' })]),
  facilities: z.array(z.string().trim().min(1).max(40)).max(15),
  openHour: z.number().int().min(0).max(23),
  closeHour: z.number().int().min(1).max(24),
  isActive: z.boolean(),
});

export const createTurfBody = turfFields.partial({
  description: true,
  image: true,
  facilities: true,
  isActive: true,
});

// PATCH: send only what changes. owner and rating are not listed, so they cannot be set.
export const updateTurfBody = turfFields.partial();
