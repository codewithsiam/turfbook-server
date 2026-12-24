import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { setAuthCookie, clearAuthCookie } from '../utils/token.js';
import { verifyGoogleToken } from '../services/google.js';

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

export async function googleLogin(req, res) {
  const { credential, role } = req.data.body;
  const google = await verifyGoogleToken(credential);
  const email = google.email.toLowerCase();

  let user = await User.findOne({ email });
  // Do not silently attach Google to a password account: whoever registered that
  // password might not be the real owner of the email (account takeover).
  if (user && !user.googleId) throw new ApiError(409, 'This email uses password login');
  if (user && user.googleId !== google.sub) throw new ApiError(401, 'Google sign-in failed');
  if (user?.isBlocked) throw new ApiError(403, 'Your account has been blocked');

  // The chosen role is used only the first time.
  user ??= await User.create({
    name: google.name || email,
    email,
    googleId: google.sub,
    photo: google.picture || '',
    role,
  });
  sendSession(res, user);
}

export function logout(req, res) {
  clearAuthCookie(res);
  res.json({ message: 'Logged out' });
}

export function me(req, res) {
  res.json({ user: req.user.toPublic() });
}
