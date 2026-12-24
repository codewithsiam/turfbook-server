import { z } from 'zod';
import { ROLES } from '../models/User.js';
import { pageQuery } from './common.js';

export const userListQuery = pageQuery.extend({
  search: z.string().trim().max(60).optional(),
  role: z.enum(ROLES).optional(),
});

export const updateUserBody = z
  .object({ role: z.enum(ROLES), isBlocked: z.boolean() })
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Nothing to change');

export const turfVisibilityBody = z.object({ isActive: z.boolean() });
