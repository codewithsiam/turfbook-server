// Fills the database with demo data. It DELETES everything first.
// Run: npm run seed   (on a production database: npm run seed -- --force)
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Turf } from '../src/models/Turf.js';
import { Booking } from '../src/models/Booking.js';
import { Payment } from '../src/models/Payment.js';
import { updateTurfRating } from '../src/services/rating.js';
import { addDays, today } from '../src/utils/time.js';

const PASSWORD = 'Turf@1234';

if (config.isProd && !process.argv.includes('--force')) {
  console.error('NODE_ENV=production: seeding would delete all data. Add --force to do it anyway.');
  process.exit(1);
}

const USERS = [
  ['Admin', 'admin@turfbook.test', 'admin'],
  ['Kamal Hossain', 'owner1@turfbook.test', 'owner'],
  ['Nusrat Jahan', 'owner2@turfbook.test', 'owner'],
  ['Rakib Hasan', 'player1@turfbook.test', 'player'],
  ['Tania Akter', 'player2@turfbook.test', 'player'],
  ['Sabbir Ahmed', 'player3@turfbook.test', 'player'],
];

// [owner index, name, sport, area, address, price, open, close, facilities]
const TURFS = [
  [0, 'Mirpur Kick Arena', 'football', 'Mirpur', 'Road 7, Mirpur 11', 1800, 6, 23, ['Floodlights', 'Parking', 'Changing room']],
  [0, 'Uttara Boundary Nets', 'cricket', 'Uttara', 'Sector 13, Road 4', 1200, 7, 22, ['Bowling machine', 'Drinking water']],
  [0, 'Dhanmondi Shuttle Hall', 'badminton', 'Dhanmondi', 'Road 27, Dhanmondi', 600, 8, 23, ['Indoor', 'Washroom']],
  [0, 'Bashundhara Hoops', 'basketball', 'Bashundhara', 'Block C, Road 6', 1000, 6, 22, ['Floodlights', 'Seating']],
  [1, 'Mohammadpur Futsal Ground', 'football', 'Mohammadpur', 'Ring Road, Mohammadpur', 1500, 6, 24, ['Floodlights', 'Washroom']],
  [1, 'Banani Tennis Court', 'tennis', 'Banani', 'Road 11, Banani', 2000, 6, 21, ['Racket rental', 'Parking']],
  [1, 'Badda Smash Point', 'badminton', 'Badda', 'Middle Badda, Gulshan Link Road', 500, 9, 23, ['Indoor', 'Drinking water']],
  [1, 'Khilgaon Sports Turf', 'cricket', 'Khilgaon', 'Taltola, Khilgaon', 1400, 7, 23, ['Floodlights', 'Changing room']],
];

// [turf, player, days from today, hour, status, rating]
const BOOKINGS = [
  [0, 0, -165, 18, 'completed', 5],
  [1, 1, -150, 9, 'completed', 4],
  [2, 2, -132, 19, 'completed', 5],
  [4, 0, -120, 20, 'completed', 4],
  [3, 1, -101, 17, 'completed', 3],
  [5, 2, -88, 7, 'completed', 5],
  [0, 1, -73, 21, 'completed', 4],
  [6, 0, -60, 18, 'completed', 4],
  [7, 2, -45, 16, 'completed', 5],
  [4, 1, -33, 22, 'cancelled'],
  [0, 0, -21, 19, 'completed', 4],
  [2, 0, -12, 20, 'completed'],
  [5, 1, -6, 8, 'completed', 4],
  [1, 0, 1, 10, 'approved'],
  [0, 2, 2, 18, 'paid'],
  [4, 0, 3, 20, 'paid'],
  [6, 1, 3, 19, 'approved'],
  [7, 0, 5, 17, 'cancelled'],
  [2, 2, 6, 18, 'paid'],
  [3, 0, 4, 16, 'held'],
];

// Not connectDB: an old database may hold indexes that clash with the new ones.
// Empty it first, then let syncIndexes drop and rebuild them.
mongoose.set('autoIndex', false);
await mongoose.connect(config.mongoUri);
const models = [User, Turf, Booking, Payment];
await Promise.all(models.map((Model) => Model.deleteMany({})));
await Promise.all(models.map((Model) => Model.syncIndexes()));

const passwordHash = await bcrypt.hash(PASSWORD, 10);
const users = await User.insertMany(
  USERS.map(([name, email, role]) => ({ name, email, role, passwordHash })),
);
const owners = users.filter((u) => u.role === 'owner');
const players = users.filter((u) => u.role === 'player');

const turfs = await Turf.insertMany(
  TURFS.map(([o, name, sport, area, address, pricePerHour, openHour, closeHour, facilities]) => ({
    owner: owners[o]._id,
    name,
    sport,
    area,
    address,
    pricePerHour,
    openHour,
    closeHour,
    facilities,
    description: `A well maintained ${sport} venue in ${area}, Dhaka.`,
  })),
);

const bookings = [];
const payments = [];
for (const [index, [t, p, offset, slot, status, rating]] of BOOKINGS.entries()) {
  const turf = turfs[t];
  const date = addDays(today(), offset);
  // Booked a few days before playing, but never in the future.
  const created = new Date(`${addDays(today(), Math.min(offset - 3, -1))}T12:00:00+06:00`);
  const booking = {
    _id: new mongoose.Types.ObjectId(),
    player: players[p]._id,
    owner: turf.owner,
    turf: turf._id,
    date,
    slot,
    price: turf.pricePerHour,
    status,
    rating,
    createdAt: created,
    updatedAt: created,
    ...(status === 'held' && { holdExpiresAt: new Date(Date.now() + config.holdMinutes * 60 * 1000) }),
  };

  // Everything that got past "held" was paid. Cancelled ones are waiting for a refund.
  if (status !== 'held') {
    booking.payment = new mongoose.Types.ObjectId();
    payments.push({
      _id: booking.payment,
      booking: booking._id,
      player: booking.player,
      owner: booking.owner,
      turf: booking.turf,
      amount: booking.price,
      tranId: `SEED${Date.now()}${index}`,
      method: index % 2 ? 'BKASH-BKash' : 'VISA-Dutch Bangla',
      status: status === 'cancelled' ? 'refund_due' : 'paid',
      paidAt: created,
      createdAt: created,
      updatedAt: created,
    });
  }
  bookings.push(booking);
}

// timestamps: false keeps our past createdAt dates, so the charts have history.
await Booking.insertMany(bookings, { timestamps: false });
await Payment.insertMany(payments, { timestamps: false });
await Promise.all(turfs.map((turf) => updateTurfRating(turf._id)));

console.log(`Seeded database "${mongoose.connection.name}":`);
console.log(`  ${users.length} users, ${turfs.length} turfs, ${bookings.length} bookings, ${payments.length} payments`);
console.log(`  Password for every account: ${PASSWORD}`);
for (const user of users) console.log(`  ${user.role.padEnd(6)} ${user.email}`);
await mongoose.disconnect();
