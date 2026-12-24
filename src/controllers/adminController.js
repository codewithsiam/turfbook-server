import { User } from '../models/User.js';
import { Turf } from '../models/Turf.js';
import { listBookings } from './bookingController.js';
import { listPayments } from './paymentController.js';
import { paginate } from '../utils/paginate.js';
import { escapeRegex } from '../utils/regex.js';
import { ApiError } from '../utils/ApiError.js';

export async function listUsers(req, res) {
  const { search, role, ...page } = req.data.query;
  const filter = {};
  if (role) filter.role = role;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  // passwordHash is select:false, so it is never included.
  res.json(await paginate(User, filter, page));
}

export async function updateUser(req, res) {
  const { id } = req.data.params;
  // Otherwise the last admin could lock everyone out of the admin panel.
  if (req.user._id.equals(id)) throw new ApiError(400, 'You cannot change your own account');

  const user = await User.findByIdAndUpdate(id, req.data.body, { returnDocument: 'after' });
  if (!user) throw new ApiError(404, 'User not found');
  res.json({ user });
}

export async function listAllTurfs(req, res) {
  const populate = [{ path: 'owner', select: 'name email' }];
  res.json(await paginate(Turf, {}, req.data.query, { populate }));
}

export async function setTurfVisibility(req, res) {
  const turf = await Turf.findByIdAndUpdate(req.data.params.id, req.data.body, {
    returnDocument: 'after',
  });
  if (!turf) throw new ApiError(404, 'Turf not found');
  res.json({ turf });
}

// Admin uses the same list code as player and owner, just with no ownership filter.
export const listAllBookings = (req, res) => listBookings(res, {}, req.data.query);
export const listAllPayments = (req, res) => listPayments(res, {}, req.data.query);
