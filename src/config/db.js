import mongoose from 'mongoose';

export async function connectDB(uri) {
  // Give up after 8s so a wrong URI shows a clear error instead of hanging.
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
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
