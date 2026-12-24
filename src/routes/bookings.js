import { Router } from 'express';
import * as bookings from '../controllers/bookingController.js';
import { verifyToken, verifyPlayer, verifyOwner } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { createBookingBody, bookingListQuery, statusBody, rateBody } from '../validators/booking.js';

export const bookingRoutes = Router();

// Every booking route needs a logged-in user.
bookingRoutes.use(verifyToken);

bookingRoutes.post('/', verifyPlayer, validate({ body: createBookingBody }), bookings.createBooking);
bookingRoutes.get('/mine', verifyPlayer, validate({ query: bookingListQuery }), bookings.myBookings);
bookingRoutes.get('/owner', verifyOwner, validate({ query: bookingListQuery }), bookings.ownerBookings);
bookingRoutes.get('/:id', validate({ params: idParams }), bookings.getBooking);
bookingRoutes.patch('/:id/cancel', verifyPlayer, validate({ params: idParams }), bookings.cancelBooking);
bookingRoutes.patch(
  '/:id/status',
  verifyOwner,
  validate({ params: idParams, body: statusBody }),
  bookings.changeStatus,
);
bookingRoutes.patch(
  '/:id/rate',
  verifyPlayer,
  validate({ params: idParams, body: rateBody }),
  bookings.rateBooking,
);
