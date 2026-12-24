import { Router } from 'express';
import * as turfs from '../controllers/turfController.js';
import { optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { listTurfsQuery, slotsQuery } from '../validators/turf.js';

export const turfRoutes = Router();

turfRoutes.get('/', validate({ query: listTurfsQuery }), turfs.listTurfs);
turfRoutes.get('/meta', turfs.turfMeta);
turfRoutes.get('/:id', optionalAuth, validate({ params: idParams }), turfs.getTurf);
turfRoutes.get(
  '/:id/slots',
  optionalAuth,
  validate({ params: idParams, query: slotsQuery }),
  turfs.getSlots,
);
