import { Router } from 'express';

export const api = Router();

api.get('/health', (req, res) => res.json({ status: 'ok' }));
