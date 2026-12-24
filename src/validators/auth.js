import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'));
// Admin is deliberately missing: nobody can sign up as admin.
const signupRole = z.enum(['player', 'owner'], 'Role must be player or owner');

export const registerBody = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(60),
  email,
  // bcrypt only uses the first 72 bytes.
  password: z.string().min(6, 'At least 6 characters').max(72),
  role: signupRole.default('player'),
});

export const loginBody = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(72),
});

export const googleBody = z.object({
  credential: z.string().min(1),
  role: signupRole.default('player'),
});
