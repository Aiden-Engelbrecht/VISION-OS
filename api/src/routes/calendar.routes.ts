import { Router } from 'express';
import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const calendarRouter = Router();

class CalendarRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CalendarRequestError';
    this.status = status;
  }
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function client(req: Request) {
  const match = req
    .get('authorization')
    ?.match(/^Bearer\s+(\S+)$/i);

  if (!match?.[1]) {
    throw new CalendarRequestError(401, 'Please sign in.');
  }

  return supabaseForUser(match[1]);
}

function bodyInput(req: Request): Record<string, unknown> {
  if (!isObject(req.body)) {
    throw new CalendarRequestError(400, 'Send a JSON object.');
  }
  return req.body;
}

function statusFor(code: string): number {
  if (/^PT(400|401|403|404|409)$/.test(code)) {
    return Number(code.slice(2));
  }
  if (code === '42501') return 403;
  if (code === '23505') return 409;
  if (
    ['23502', '23514', '22007', '22008', '22P02'].includes(code)
  ) {
    return 400;
  }
  return 500;
}

const endpoint: RequestHandler = async (req, res, next) => {
  try {
    const body = bodyInput(req);

    const operation =
      typeof body.operation === 'string' ? body.operation : '';

    const input = isObject(body.input) ? body.input : {};

    if (!operation) {
      throw new CalendarRequestError(400, 'Missing operation.');
    }

    const { data, error } = await client(req).rpc(
      'calendar_workspace',
      {
        p_operation: operation,
        p_input: input,
      },
    );

    if (error) {
      const status = statusFor(error.code);

      res.status(status).json({
        error: error.code?.startsWith('PT')
          ? error.message
          : 'The calendar request failed.',
      });
      return;
    }

    res.json(data);
  } catch (error: unknown) {
    next(error);
  }
};

calendarRouter.use(requireAuth);
calendarRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
calendarRouter.post('/rpc', endpoint);

calendarRouter.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof CalendarRequestError) {
      res.status(error.status).json({ error: error.message });
      return;
    }

    res.status(500).json({
      error: 'The calendar service is unavailable.',
    });
  },
);