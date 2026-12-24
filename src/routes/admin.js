import { Router } from 'express';
import * as admin from '../controllers/adminController.js';
import { verifyToken, verifyAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParams, pageQuery } from '../validators/common.js';
import { bookingListQuery } from '../validators/booking.js';
import { paymentListQuery } from '../validators/payment.js';
import { userListQuery, updateUserBody, turfVisibilityBody } from '../validators/admin.js';

export const adminRoutes = Router();

// Applied to the whole router, so a new admin route cannot forget the check.
adminRoutes.use(verifyToken, verifyAdmin);

adminRoutes.get('/users', validate({ query: userListQuery }), admin.listUsers);
adminRoutes.patch(
  '/users/:id',
  validate({ params: idParams, body: updateUserBody }),
  admin.updateUser,
);
adminRoutes.get('/turfs', validate({ query: pageQuery }), admin.listAllTurfs);
adminRoutes.patch(
  '/turfs/:id',
  validate({ params: idParams, body: turfVisibilityBody }),
  admin.setTurfVisibility,
);
adminRoutes.get('/bookings', validate({ query: bookingListQuery }), admin.listAllBookings);
adminRoutes.get('/payments', validate({ query: paymentListQuery }), admin.listAllPayments);
