import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';

export const authRouter = Router();

authRouter.get('/me', requireAuth, (_req, res) => {
  res.status(200).json({
    user: res.locals.authUser,
  });
});