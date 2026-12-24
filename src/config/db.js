import mongoose from 'mongoose';

export async function connectDB(uri) {
  await mongoose.connect(uri);
  // Wait for indexes: the no-double-booking unique index must exist before we take requests.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}
