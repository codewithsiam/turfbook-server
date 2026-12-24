import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// httpOnly: page JavaScript cannot read the token, so an XSS bug cannot steal it.
// secure + sameSite none: required to send the cookie between two different domains.
const cookieOptions = () => ({
  httpOnly: true,
  secure: config.isProd,
  sameSite: config.isProd ? 'none' : 'lax',
  path: '/',
});

export function setAuthCookie(res, user) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie('token', token, { ...cookieOptions(), maxAge: WEEK_MS });
}

export function clearAuthCookie(res) {
  res.clearCookie('token', cookieOptions());
}

export function readToken(token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
}
