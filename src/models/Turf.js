import mongoose from 'mongoose';

export const SPORTS = ['football', 'cricket', 'badminton', 'basketball', 'tennis'];

const turfSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    sport: { type: String, enum: SPORTS, required: true },
    area: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    pricePerHour: { type: Number, required: true, min: 10 },
    image: { type: String, default: '' },
    facilities: [String],
    openHour: { type: Number, required: true, min: 0, max: 23 },
    closeHour: { type: Number, required: true, min: 1, max: 24 },
    rating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Matches the public list: visible turfs filtered by area/sport and sorted by price.
turfSchema.index({ isActive: 1, area: 1, sport: 1, pricePerHour: 1 });

export const Turf = mongoose.model('Turf', turfSchema);
