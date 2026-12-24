import { Turf } from '../models/Turf.js';
import { Booking, ACTIVE_STATUSES, HOLD_MINUTES } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { releaseExpiredHolds } from '../services/holds.js';
import { updateTurfRating } from '../services/rating.js';
import { paginate } from '../utils/paginate.js';
import { ApiError } from '../utils/ApiError.js';
import { addDays, isPastSlot, today, MAX_DAYS_AHEAD } from '../utils/time.js';

// What every booking list and detail sends along with the booking.
export const BOOKING_POPULATE = [
  { path: 'turf', select: 'name area sport address' },
  { path: 'player', select: 'name email' },
  { path: 'payment', select: 'status tranId' },
];

const GROUPS = {
  active: ['pending', 'paid', 'approved'],
  history: ['completed', 'cancelled'],
};

export async function listBookings(res, scope, { status, group, ...page }) {
  await releaseExpiredHolds(scope);
  const filter = { ...scope };
  if (group) filter.status = { $in: GROUPS[group] };
  if (status) filter.status = status;
  res.json(await paginate(Booking, filter, page, { populate: BOOKING_POPULATE }));
}

export const myBookings = (req, res) =>
  listBookings(res, { player: req.user._id }, req.data.query);

export const ownerBookings = (req, res) =>
  listBookings(res, { owner: req.user._id }, req.data.query);

export async function getBooking(req, res) {
  const { id } = req.data.params;
  await releaseExpiredHolds({ _id: id });
  const booking = await Booking.findById(id);
  if (!booking) throw new ApiError(404, 'Booking not found');

  const { user } = req;
  const allowed =
    user.role === 'admin' || booking.player.equals(user._id) || booking.owner.equals(user._id);
  if (!allowed) throw new ApiError(403, 'This is not your booking');

  res.json({ booking: await booking.populate(BOOKING_POPULATE) });
}

export async function createBooking(req, res) {
  const { turf: turfId, date, slot } = req.data.body;

  const turf = await Turf.findOne({ _id: turfId, isActive: true });
  if (!turf) throw new ApiError(404, 'Turf not found');
  if (slot < turf.openHour || slot >= turf.closeHour) {
    throw new ApiError(400, 'The turf is closed at that hour');
  }
  if (isPastSlot(date, slot)) throw new ApiError(400, 'That time has already passed');
  if (date > addDays(today(), MAX_DAYS_AHEAD)) {
    throw new ApiError(400, `You can book at most ${MAX_DAYS_AHEAD} days ahead`);
  }

  await releaseExpiredHolds({ turf: turf._id, date });

  // Layer 1: a friendly check that catches the normal case.
  const taken = await Booking.exists({
    turf: turf._id,
    date,
    slot,
    status: { $in: ACTIVE_STATUSES },
  });
  if (taken) throw new ApiError(409, 'This slot is already booked');

  // Layer 2: if two requests pass the check together, the unique index lets only one
  // insert succeed; the other throws error 11000, which errorHandler turns into 409.
  const booking = await Booking.create({
    player: req.user._id,
    owner: turf.owner,
    turf: turf._id,
    date,
    slot,
    price: turf.pricePerHour, // never taken from the client
    expiresAt: new Date(Date.now() + HOLD_MINUTES * 60 * 1000),
  });
  res.status(201).json({ booking });
}

// Explains why an atomic update matched nothing: missing, not yours, or wrong status.
async function explainRejected(id, field, userId, message) {
  const booking = await Booking.findById(id);
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (!booking[field].equals(userId)) throw new ApiError(403, 'This is not your booking');
  throw new ApiError(409, message);
}

// The current status and the owner are part of the filter, so the check and the change
// happen in one atomic step: two clicks cannot apply two transitions.
export async function cancelBooking(req, res) {
  const { id } = req.data.params;
  const booking = await Booking.findOneAndUpdate(
    { _id: id, player: req.user._id, status: 'pending' },
    { status: 'cancelled', $unset: { expiresAt: 1 } },
    { returnDocument: 'after' },
  );
  if (!booking) {
    await explainRejected(id, 'player', req.user._id, 'Only pending bookings can be cancelled');
  }
  res.json({ booking });
}

const ACTIONS = {
  approve: { from: ['paid'], to: 'approved' },
  decline: { from: ['paid', 'approved'], to: 'cancelled' },
  complete: { from: ['approved'], to: 'completed' },
};

export async function changeStatus(req, res) {
  const { id } = req.data.params;
  const { action } = req.data.body;
  const { from, to } = ACTIONS[action];

  const booking = await Booking.findOneAndUpdate(
    { _id: id, owner: req.user._id, status: { $in: from } },
    { status: to },
    { returnDocument: 'after' },
  );
  if (!booking) {
    await explainRejected(id, 'owner', req.user._id, `Cannot ${action} this booking now`);
  }

  // A declined booking was already paid for, so the money has to go back.
  if (action === 'decline' && booking.payment) {
    await Payment.updateOne({ _id: booking.payment }, { status: 'refund_due' });
  }
  res.json({ booking });
}

export async function rateBooking(req, res) {
  const { id } = req.data.params;
  const booking = await Booking.findOneAndUpdate(
    { _id: id, player: req.user._id, status: 'completed', rating: { $exists: false } },
    { rating: req.data.body.rating },
    { returnDocument: 'after' },
  );
  if (!booking) {
    const message = 'You can rate a completed booking only once';
    await explainRejected(id, 'player', req.user._id, message);
  }
  await updateTurfRating(booking.turf);
  res.json({ booking });
}
