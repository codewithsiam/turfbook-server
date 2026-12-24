import mongoose from 'mongoose';

export const ROLES = ['player', 'owner', 'admin'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Not returned by queries unless asked for with .select('+passwordHash').
    passwordHash: { type: String, select: false },
    googleId: String,
    photo: { type: String, default: '' },
    role: { type: String, enum: ROLES, default: 'player' },
    isBlocked: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// The only user fields the API ever sends about the logged-in user.
userSchema.methods.toPublic = function () {
  const { _id, name, email, role, photo } = this;
  return { _id, name, email, role, photo };
};

export const User = mongoose.model('User', userSchema);
