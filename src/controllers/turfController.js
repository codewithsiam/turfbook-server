import { Turf } from '../models/Turf.js';
import { Booking, ACTIVE_STATUSES } from '../models/Booking.js';
import { releaseExpiredHolds } from '../services/holds.js';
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
  await releaseExpiredHolds({ turf: turf._id, date });

  const taken = await Booking.find({ turf: turf._id, date, status: { $in: ACTIVE_STATUSES } });
  const bookedSlots = new Set(taken.map((booking) => booking.slot));
  const tooFar = date > addDays(today(), MAX_DAYS_AHEAD);

  const slots = [];
  for (let slot = turf.openHour; slot < turf.closeHour; slot++) {
    let status = 'available';
    if (isPastSlot(date, slot)) status = 'past';
    // Dates beyond the booking window are not bookable either.
    else if (bookedSlots.has(slot) || tooFar) status = 'booked';
    slots.push({ slot, status });
  }
  res.json({ date, slots });
}
