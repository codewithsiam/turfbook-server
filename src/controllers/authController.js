import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { setAuthCookie, clearAuthCookie } from '../utils/token.js';

function sendSession(res, user, status = 200) {
  setAuthCookie(res, user);
  res.status(status).json({ user: user.toPublic() });
}

export async function register(req, res) {
  const { password, ...fields } = req.data.body;
  const passwordHash = await bcrypt.hash(password, 10);
  // A duplicate email hits the unique index and becomes a 409 in errorHandler.
  const user = await User.create({ ...fields, passwordHash });
  sendSession(res, user, 201);
}

export async function login(req, res) {
  const { email, password } = req.data.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = user?.passwordHash && (await bcrypt.compare(password, user.passwordHash));
  // Same message for both cases so nobody can probe which emails exist.
  if (!ok) throw new ApiError(401, 'Invalid email or password');
  if (user.isBlocked) throw new ApiError(403, 'Your account has been blocked');
  sendSession(res, user);
}

export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
}

export function me(req, res) {
  res.json({ user: req.user.toPublic() });
}
