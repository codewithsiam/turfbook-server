import { Router } from 'express';
import * as turfs from '../controllers/turfController.js';
import { optionalAuth, verifyToken, verifyOwner } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParams, pageQuery } from '../validators/common.js';
import { listTurfsQuery, slotsQuery, createTurfBody, updateTurfBody } from '../validators/turf.js';

export const turfRoutes = Router();

turfRoutes.get('/', validate({ query: listTurfsQuery }), turfs.listTurfs);
turfRoutes.get('/meta', turfs.turfMeta);
// "/mine" must be declared before "/:id", otherwise "mine" is read as an id.
turfRoutes.get('/mine', verifyToken, verifyOwner, validate({ query: pageQuery }), turfs.myTurfs);
turfRoutes.post('/', verifyToken, verifyOwner, validate({ body: createTurfBody }), turfs.createTurf);
turfRoutes.patch(
  '/:id',
  verifyToken,
  verifyOwner,
  validate({ params: idParams, body: updateTurfBody }),
  turfs.updateTurf,
);
turfRoutes.delete('/:id', verifyToken, verifyOwner, validate({ params: idParams }), turfs.deleteTurf);
turfRoutes.get('/:id', optionalAuth, validate({ params: idParams }), turfs.getTurf);
turfRoutes.get(
  '/:id/slots',
  optionalAuth,
  validate({ params: idParams, query: slotsQuery }),
  turfs.getSlots,
);
