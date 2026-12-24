import { User } from '../models/User.js';
import { readToken } from '../utils/token.js';
import { ApiError } from '../utils/ApiError.js';

async function userFromCookie(req) {
  const token = req.cookies?.token;
  if (!token) return null;
  try {
    const { sub } = readToken(token);
    return await User.findById(sub);
  } catch (err) {
    if (err.name.includes('Token') || err.name === 'NotBeforeError') return null;
    throw err;
  }
}

// The user is loaded from the database on every request (not trusted from the token),
// so blocking someone or changing their role takes effect immediately.
export async function verifyToken(req, res, next) {
  const user = await userFromCookie(req);
  if (!user) throw new ApiError(401, 'Please log in');
  if (user.isBlocked) throw new ApiError(403, 'Your account has been blocked');
  req.user = user;
  next();
}

// For public routes that show a bit more to a logged-in owner or admin.
export async function optionalAuth(req, res, next) {
  const user = await userFromCookie(req);
  if (user && !user.isBlocked) req.user = user;
  next();
}

// Always used after verifyToken. A valid token with the wrong role gets 403.
const verifyRole = (role) => (req, res, next) => {
  if (req.user.role !== role) throw new ApiError(403, `Only a ${role} can do this`);
  next();
};

export const verifyPlayer = verifyRole('player');
export const verifyOwner = verifyRole('owner');
export const verifyAdmin = verifyRole('admin');
