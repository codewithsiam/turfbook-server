import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { Turf } from '../models/Turf.js';
import { User } from '../models/User.js';
import { monthlyChart } from '../services/monthlyChart.js';
import { expireHolds } from '../services/holds.js';
import { today } from '../utils/time.js';

// Money only counts when the payment status is "paid" (refunds are excluded).
async function paidTotal(match) {
  const [row] = await Payment.aggregate([
    { $match: { ...match, status: 'paid' } },
    { $group: { _id: null, total: { $sum: '$amount' } } },
  ]);
  return row?.total ?? 0;
}

// Owner and admin counts leave out holds that never turned into a paid booking.
const PAID_FOR = { payment: { $exists: true } };

// Aggregations do not convert types, so we pass req.user._id (a real ObjectId).
export async function playerStats(req, res) {
  const player = req.user._id;
  await expireHolds({ player });
  const [totalBookings, upcoming, completed, totalSpent, chart] = await Promise.all([
    Booking.countDocuments({ player }),
    Booking.countDocuments({
      player,
      status: { $in: ['held', 'paid', 'approved'] },
      date: { $gte: today() },
    }),
    Booking.countDocuments({ player, status: 'completed' }),
    paidTotal({ player }),
    monthlyChart(Payment, { player, status: 'paid' }, 'paidAt', '$amount'),
  ]);
  res.json({ totalBookings, upcoming, completed, totalSpent, chart });
}

export async function ownerStats(req, res) {
  const owner = req.user._id;
  await expireHolds({ owner });
  const [totalTurfs, totalBookings, awaitingApproval, totalEarnings, chart] = await Promise.all([
    Turf.countDocuments({ owner }),
    Booking.countDocuments({ owner, ...PAID_FOR }),
    Booking.countDocuments({ owner, status: 'paid' }),
    paidTotal({ owner }),
    monthlyChart(Payment, { owner, status: 'paid' }, 'paidAt', '$amount'),
  ]);
  res.json({ totalTurfs, totalBookings, awaitingApproval, totalEarnings, chart });
}

export async function adminStats(req, res) {
  await expireHolds();
  const [totalUsers, totalTurfs, totalBookings, totalRevenue, chart] = await Promise.all([
    User.countDocuments(),
    Turf.countDocuments(),
    Booking.countDocuments(PAID_FOR),
    paidTotal({}),
    monthlyChart(Booking, PAID_FOR, 'createdAt'),
  ]);
  res.json({ totalUsers, totalTurfs, totalBookings, totalRevenue, chart });
}
