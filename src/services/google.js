import { OAuth2Client } from 'google-auth-library';
import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const client = new OAuth2Client();

// Checks Google's signature and that the ID token was made for OUR client id.
export async function verifyGoogleToken(credential) {
  if (!config.googleClientId) {
    throw new ApiError(503, 'Google login is not configured on the server');
  }
  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: config.googleClientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new ApiError(401, 'Google sign-in failed');
  }
  if (!payload.email_verified) throw new ApiError(401, 'Your Google email is not verified');
  return payload;
}
