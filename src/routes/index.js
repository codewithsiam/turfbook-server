import { Router } from 'express';
import { authRoutes } from './auth.js';

export const api = Router();

api.get('/health', (req, res) => res.json({ status: 'ok' }));
api.use('/auth', authRoutes);
