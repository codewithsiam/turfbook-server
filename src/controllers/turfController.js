import { Turf } from '../models/Turf.js';
import { Booking, ACTIVE_STATUSES } from '../models/Booking.js';
import { ApiError } from '../utils/ApiError.js';
import { addDays, isPastSlot, today, MAX_DAYS_AHEAD } from '../utils/time.js';
import { paginate } from '../utils/paginate.js';
import { escapeRegex } from '../utils/regex.js';

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { pricePerHour: 1 },
  price_desc: { pricePerHour: -1 },
  rating: { rating: -1, ratingCount: -1 },
};

export async function listTurfs(req, res) {
  const { search, area, sport, minPrice, maxPrice, sort, ...page } = req.data.query;

  // Search, filter, sort and pagination all happen in MongoDB, not in the browser.
  const filter = { isActive: true };
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { area: regex }];
  }
  if (area) filter.area = area;
  if (sport) filter.sport = sport;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.pricePerHour = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }

  res.json(await paginate(Turf, filter, page, { sort: SORTS[sort] }));
}

// Options for the filter dropdowns, taken from turfs that really exist.
export async function turfMeta(req, res) {
  const [areas, sports] = await Promise.all([
    Turf.distinct('area', { isActive: true }),
    Turf.distinct('sport', { isActive: true }),
  ]);
  res.json({ areas: areas.sort(), sports: sports.sort() });
}

// Hidden turfs look like "not found" to everyone except their owner and admins.
async function findVisibleTurf(id, user) {
  const turf = await Turf.findById(id);
  const canSeeHidden = user && (user.role === 'admin' || turf?.owner.equals(user._id));
  if (!turf || (!turf.isActive && !canSeeHidden)) throw new ApiError(404, 'Turf not found');
  return turf;
}

export async function getTurf(req, res) {
  res.json({ turf: await findVisibleTurf(req.data.params.id, req.user) });
}

export async function getSlots(req, res) {
  const { date } = req.data.query;
  const turf = await findVisibleTurf(req.data.params.id, req.user);
  // Read only: a lapsed hold simply does not match, swept or not.
  const taken = await Booking.find({
    turf: turf._id,
    date,
    $or: [
      { status: { $in: ACTIVE_STATUSES.filter((s) => s !== 'held') } },
      { status: 'held', holdExpiresAt: { $gt: new Date() } },
    ],
  });
  const bySlot = new Map(taken.map((b) => [b.slot, b.status === 'held' ? 'held' : 'booked']));
  const tooFar = date > addDays(today(), MAX_DAYS_AHEAD);

  const slots = [];
  for (let slot = turf.openHour; slot < turf.closeHour; slot++) {
    let status = 'available';
    if (isPastSlot(date, slot)) status = 'past';
    // Dates beyond the booking window are not bookable either.
    else if (tooFar) status = 'booked';
    else status = bySlot.get(slot) ?? status;
    slots.push({ slot, status });
  }
  res.json({ date, slots });
}

function checkHours({ openHour, closeHour }) {
  if (closeHour <= openHour) {
    const message = 'Closing hour must be after opening hour';
    throw new ApiError(400, message, { closeHour: message });
  }
}

// Ownership check on the server: hiding buttons in the UI is not security.
async function findOwnTurf(req) {
  const turf = await Turf.findById(req.data.params.id);
  if (!turf) throw new ApiError(404, 'Turf not found');
  if (!turf.owner.equals(req.user._id)) throw new ApiError(403, 'This is not your turf');
  return turf;
}

export async function myTurfs(req, res) {
  res.json(await paginate(Turf, { owner: req.user._id }, req.data.query));
}

export async function createTurf(req, res) {
  checkHours(req.data.body);
  const turf = await Turf.create({ ...req.data.body, owner: req.user._id });
  res.status(201).json({ turf });
}

export async function updateTurf(req, res) {
  const turf = await findOwnTurf(req);
  turf.set(req.data.body);
  checkHours(turf);
  await turf.save();
  res.json({ turf });
}

export async function deleteTurf(req, res) {
  const turf = await findOwnTurf(req);
  // Deleting would orphan bookings and payments, so turfs with history can only be hidden.
  if (await Booking.exists({ turf: turf._id })) {
    throw new ApiError(409, 'This turf has booking history, hide it instead');
  }
  await turf.deleteOne();
  res.json({ message: 'Turf deleted' });
}
