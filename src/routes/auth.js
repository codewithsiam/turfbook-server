import { Router } from 'express';
import * as auth from '../controllers/authController.js';
import { verifyToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { registerBody, loginBody, googleBody } from '../validators/auth.js';

export const authRoutes = Router();

authRoutes.post('/register', validate({ body: registerBody }), auth.register);
authRoutes.post('/login', validate({ body: loginBody }), auth.login);
authRoutes.post('/google', validate({ body: googleBody }), auth.googleLogin);
authRoutes.post('/logout', auth.logout);
authRoutes.get('/me', verifyToken, auth.me);
