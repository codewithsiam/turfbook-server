import { Router } from 'express';
import * as stats from '../controllers/statsController.js';
import { verifyToken, verifyPlayer, verifyOwner, verifyAdmin } from '../middleware/auth.js';

export const statsRoutes = Router();

statsRoutes.use(verifyToken);
statsRoutes.get('/player', verifyPlayer, stats.playerStats);
statsRoutes.get('/owner', verifyOwner, stats.ownerStats);
statsRoutes.get('/admin', verifyAdmin, stats.adminStats);
