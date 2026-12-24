import { Router } from 'express';
import { adminRoutes } from './admin.js';
import { statsRoutes } from './stats.js';
import { paymentRoutes } from './payments.js';
import { bookingRoutes } from './bookings.js';
import { turfRoutes } from './turfs.js';
import { authRoutes } from './auth.js';

export const api = Router();

api.get('/health', (req, res) => res.json({ status: 'ok' }));
api.use('/auth', authRoutes);
api.use('/turfs', turfRoutes);
api.use('/bookings', bookingRoutes);
api.use('/payments', paymentRoutes);
api.use('/stats', statsRoutes);
api.use('/admin', adminRoutes);
