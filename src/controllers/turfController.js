import { Turf } from '../models/Turf.js';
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
