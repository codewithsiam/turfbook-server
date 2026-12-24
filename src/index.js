import { config } from './config/env.js';
import { connectDB } from './config/db.js';
import { app } from './app.js';
import { startHoldSweeper } from './services/holds.js';

try {
  await connectDB(config.mongoUri);
  startHoldSweeper();
  app.listen(config.port, () => console.log(`API listening on port ${config.port}`));
} catch (err) {
  console.error('Failed to start:', err.message);
  process.exit(1);
}
