import type { RequestHandler } from 'express';
import { supabaseAuth } from '../lib/supabase.js';

export const requireAuth: RequestHandler = async (req, res, next) => {
  const match = req
    .header('authorization')
    ?.match(/^Bearer (\S+)$/i);

  const unauthorized = () =>
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sign in to continue.',
      },
    });

  const unavailable = () =>
    res.status(503).json({
      error: {
        code: 'AUTH_UNAVAILABLE',
        message: 'Authentication is temporarily unavailable.',
      },
    });

  if (!match) {
    unauthorized();
    return;
  }

  try {
    const { data, error } = await supabaseAuth.auth.getUser(match[1]);

    if (error) {
      if (!error.status || error.status >= 500 || error.status === 429) {
        unavailable();
      } else {
        unauthorized();
      }

      return;
    }

    if (!data.user) {
      unauthorized();
      return;
    }

    res.locals.authUser = {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  } catch {
    unavailable();
    return;
  }

  next();
};