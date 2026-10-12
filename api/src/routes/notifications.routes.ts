import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';

import { supabaseForUser } from '../lib/supabaseForUser.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const notificationsRouter = Router();

class RequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function client(req: Request) {
  const authorization = req.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    throw new RequestError(401, 'Please sign in again.');
  }

  return supabaseForUser(match[1]!);
}

function statusFor(code: string): number {
  if (/^PT(400|401|403|404|409)$/.test(code)) {
    return Number(code.slice(2));
  }

  if (code === '42501') {
    return 403;
  }

  return 500;
}

function endpoint(
  handler: (
    req: Request,
    res: Response,
  ) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

function singleQueryValue(
  value: unknown,
  name: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new RequestError(
      400,
      `${name} must be a single value.`,
    );
  }

  return value;
}

function integerQuery(
  value: unknown,
  name: string,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const raw = singleQueryValue(value, name);

  if (raw === undefined || raw === '') {
    return fallback;
  }

  if (!/^\d+$/.test(raw)) {
    throw new RequestError(
      400,
      `${name} must be a whole number.`,
    );
  }

  const parsed = Number(raw);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new RequestError(
      400,
      `${name} is outside the supported range.`,
    );
  }

  return parsed;
}

function pathId(req: Request): number {
  const raw = req.params.id;

  if (
    typeof raw !== 'string' ||
    !/^[1-9]\d*$/.test(raw)
  ) {
    throw new RequestError(
      400,
      'Invalid notification ID.',
    );
  }

  const id = Number(raw);

  if (
    !Number.isSafeInteger(id) ||
    id > 2147483647
  ) {
    throw new RequestError(
      400,
      'Invalid notification ID.',
    );
  }

  return id;
}

async function rpc(
  req: Request,
  functionName: string,
  values: Record<string, unknown> = {},
) {
  const { data, error } = await client(req).rpc(
    functionName,
    values,
  );

  if (error) {
    const status = statusFor(error.code);

    throw new RequestError(
      status,
      status === 500
        ? 'The database could not complete the notification request.'
        : error.message,
    );
  }

  return data;
}

notificationsRouter.use(requireAuth);

notificationsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

notificationsRouter.get(
  '/',
  endpoint(async (req, res) => {
    const status =
      singleQueryValue(req.query.status, 'status') ??
      'all';

    const category =
      singleQueryValue(
        req.query.category,
        'category',
      ) ?? null;

    const limit = integerQuery(
      req.query.limit,
      'limit',
      20,
      1,
      50,
    );

    const offset = integerQuery(
      req.query.offset,
      'offset',
      0,
      0,
      1000000,
    );

    const data = await rpc(
      req,
      'list_notifications',
      {
        p_status: status,
        p_category: category,
        p_limit: limit,
        p_offset: offset,
      },
    );

    res.status(200).json(data);
  }),
);

notificationsRouter.get(
  '/unread-count',
  endpoint(async (req, res) => {
    const data = await rpc(
      req,
      'notification_unread_count',
    );

    res.status(200).json(data);
  }),
);

notificationsRouter.patch(
  '/:id',
  endpoint(async (req, res) => {
    if (
      typeof req.body !== 'object' ||
      req.body === null ||
      Array.isArray(req.body)
    ) {
      throw new RequestError(
        400,
        'Send a JSON object.',
      );
    }

    const keys = Object.keys(
      req.body as Record<string, unknown>,
    );

    if (
      keys.length !== 1 ||
      keys[0] !== 'is_read'
    ) {
      throw new RequestError(
        400,
        'Only is_read can be changed.',
      );
    }

    const isRead = (
      req.body as Record<string, unknown>
    ).is_read;

    if (typeof isRead !== 'boolean') {
      throw new RequestError(
        400,
        'is_read must be true or false.',
      );
    }

    const data = await rpc(
      req,
      'set_notification_read',
      {
        p_notification_id: pathId(req),
        p_is_read: isRead,
      },
    );

    res.status(200).json(data);
  }),
);

notificationsRouter.post(
  '/read-all',
  endpoint(async (req, res) => {
    if (
      typeof req.body !== 'object' ||
      req.body === null ||
      Array.isArray(req.body) ||
      Object.keys(
        req.body as Record<string, unknown>,
      ).length > 0
    ) {
      throw new RequestError(
        400,
        'Send an empty JSON object.',
      );
    }

    const data = await rpc(
      req,
      'mark_all_notifications_read',
    );

    res.status(200).json(data);
  }),
);

notificationsRouter.use(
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

    if (error instanceof RequestError) {
      res.status(error.status).json({
        error: error.message,
      });
      return;
    }

    res.status(503).json({
      error:
        'The notification service is temporarily unavailable.',
    });
  },
);