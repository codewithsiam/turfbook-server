import { Turf } from '../models/Turf.js';
import { Booking, ACTIVE_STATUSES } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { config } from '../config/env.js';
import { expireHolds } from '../services/holds.js';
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
  active: ['held', 'paid', 'approved'],
  history: ['completed', 'cancelled', 'expired'],
};

export async function listBookings(res, scope, { status, group, ...page }) {
  await expireHolds(scope);
  const filter = { ...scope };
  if (group) filter.status = { $in: GROUPS[group] };
  if (status) filter.status = status;
  res.json(await paginate(Booking, filter, page, { populate: BOOKING_POPULATE }));
}

export const myBookings = (req, res) =>
  listBookings(res, { player: req.user._id }, req.data.query);

export const ownerBookings = (req, res) =>
  // Owners only see bookings that were paid for, not other people's temporary holds.
  listBookings(res, { owner: req.user._id, payment: { $exists: true } }, req.data.query);

export async function getBooking(req, res) {
  const { id } = req.data.params;
  await expireHolds({ _id: id });
  const booking = await Booking.findById(id);
  if (!booking) throw new ApiError(404, 'Booking not found');

  const { user } = req;
  const allowed =
    user.role === 'admin' || booking.player.equals(user._id) || booking.owner.equals(user._id);
  if (!allowed) throw new ApiError(403, 'This is not your booking');

  // serverTime lets the countdown ignore a wrong clock on the player's device.
  const serverTime = new Date().toISOString();
  res.json({ booking: await booking.populate(BOOKING_POPULATE), serverTime });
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

  const player = req.user._id;
  // Free what has lapsed first: stale holds of this slot, and this player's own.
  await expireHolds({ $or: [{ turf: turf._id, date, slot }, { player }] });

  // Layer 1: a friendly check that catches the normal case.
  const taken = await Booking.findOne({
    turf: turf._id,
    date,
    slot,
    status: { $in: ACTIVE_STATUSES },
  });
  if (taken && taken.status !== 'held') throw new ApiError(409, 'This slot is already booked');
  if (taken && !taken.player.equals(player)) {
    throw new ApiError(409, 'Someone is holding this slot');
  }

  // Only now give up the previous hold, so a refused attempt does not cost it.
  const previous = await Booking.findOneAndUpdate(
    { player, status: 'held' },
    { status: 'cancelled' },
  );

  // Layer 2: if two requests pass the check together, the unique index lets only one
  // insert succeed; the other throws error 11000, which errorHandler turns into 409.
  let booking;
  try {
    booking = await Booking.create({
      player,
      owner: turf.owner,
      turf: turf._id,
      date,
      slot,
      price: turf.pricePerHour, // never taken from the client
      holdExpiresAt: new Date(Date.now() + config.holdMinutes * 60 * 1000),
    });
  } catch (err) {
    // Lost the race for the slot: give the previous hold back.
    if (previous && err.code === 11000 && err.keyPattern?.slot) await restoreHold(previous._id);
    throw err;
  }
  res.status(201).json({ booking, serverTime: new Date().toISOString() });
}

async function restoreHold(id) {
  try {
    await Booking.updateOne({ _id: id, status: 'cancelled' }, { status: 'held' });
  } catch (err) {
    // Its slot (or the player's one hold) was taken in the meantime.
    if (err.code !== 11000) throw err;
  }
}

// Explains why an atomic update matched nothing: missing, not yours, or wrong status.
async function explainRejected(id, field, userId, message) {
  const booking = await Booking.findById(id);
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (!booking[field].equals(userId)) throw new ApiError(403, 'This is not your booking');
  throw new ApiError(409, message);
}

// Gives the slot back early (Cancel button, or leaving the checkout page).
export async function releaseHold(req, res) {
  const { id } = req.data.params;
  // An already lapsed hold stays "expired", so a late payment can still be honoured.
  await expireHolds({ _id: id });
  // The owner and status are in the filter: a paid booking can never be touched here.
  const booking = await Booking.findOneAndUpdate(
    { _id: id, player: req.user._id, status: 'held' },
    { status: 'cancelled' },
    { returnDocument: 'after' },
  );
  if (booking) return res.json({ released: true, booking });

  const existing = await Booking.findById(id);
  if (!existing) throw new ApiError(404, 'Booking not found');
  if (!existing.player.equals(req.user._id)) throw new ApiError(403, 'This is not your booking');
  res.json({ released: false, booking: existing });
}

// The current status and the owner are part of the filter, so the check and the change
// happen in one atomic step: two clicks cannot apply two transitions.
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
