import { Router } from 'express';
import * as turfs from '../controllers/turfController.js';
import { validate } from '../middleware/validate.js';
import { listTurfsQuery } from '../validators/turf.js';

export const turfRoutes = Router();

turfRoutes.get('/', validate({ query: listTurfsQuery }), turfs.listTurfs);
turfRoutes.get('/meta', turfs.turfMeta);
