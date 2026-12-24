import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config/env.js';
import { api } from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export const app = express();

// Render and Vercel sit behind a proxy; needed for correct protocol and IP.
app.set('trust proxy', 1);
app.use(helmet());
// credentials: true lets the browser send our auth cookie from the client's domain.
app.use(cors({ origin: config.clientUrl, credentials: true }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());

app.get('/', (req, res) => res.json({ name: 'TurfBook API', health: '/api/health' }));
app.use('/api', api);
app.use(notFound);
app.use(errorHandler);
