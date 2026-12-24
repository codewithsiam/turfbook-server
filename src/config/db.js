import mongoose from 'mongoose';

export async function connectDB(uri) {
  await mongoose.connect(uri);
  // Wait for indexes: the no-double-booking unique index must exist before we take requests.
  try {
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  } catch (err) {
    // Typically a database from an older version that still has the old index.
    throw new Error(
      `Could not build database indexes (${err.message}). ` +
        'For demo data run "npm run seed"; otherwise drop the old booking indexes.',
    );
  }
}
