import { Router } from 'express';
import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const projectsRouter = Router();

class ProjectRequestError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProjectRequestError';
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
  const authorization =
    req.get('authorization') ?? '';

  const match =
    /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match?.[1]) {
    throw new ProjectRequestError(
      401,
      'Please sign in again.',
    );
  }

  return supabaseForUser(match[1]);
}

function queryInput(
  req: Request,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (
    const [key, value]
    of Object.entries(req.query)
  ) {
    if (typeof value !== 'string') {
      throw new ProjectRequestError(
        400,
        'Query parameters must contain single values.',
      );
    }

    result[key] = value;
  }

  return result;
}

function bodyInput(
  req: Request,
): Record<string, unknown> {
  if (Object.keys(req.query).length > 0) {
    throw new ProjectRequestError(
      400,
      'This operation does not accept query parameters.',
    );
  }

  if (!isObject(req.body)) {
    throw new ProjectRequestError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function pathId(req: Request): number {
  const value = req.params.id;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    value.length > 10 ||
    Number(value) > 2147483647
  ) {
    throw new ProjectRequestError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function databaseStatus(code: string): number {
  if (/^PT(400|401|403|404|409)$/.test(code)) {
    return Number(code.slice(2));
  }

  if (code === '42501') return 403;

  if (
    code === '23505' ||
    code === '23P01'
  ) {
    return 409;
  }

  if (
    [
      '23502',
      '23503',
      '23514',
      '22003',
      '22007',
      '22008',
      '22P02',
    ].includes(code)
  ) {
    return 400;
  }

  if (
    code === '40001' ||
    code === '40P01'
  ) {
    return 409;
  }

  return 500;
}

async function callDatabase(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } =
    await client(req).rpc(
      'projects_workspace',
      {
        p_operation: operation,
        p_input: input,
      },
    );

  if (error) {
    const status =
      databaseStatus(error.code);

    const message =
      error.code.startsWith('PT')
        ? error.message
        : status === 409
          ? 'The request conflicts with saved data. Refresh before retrying.'
          : status === 400
            ? 'The request violates a data rule. Check the supplied values.'
            : status === 403
              ? 'Access denied.'
              : 'The project database request failed. Check the migration setup.';

    throw new ProjectRequestError(
      status,
      message,
      {
        cause: error,
      },
    );
  }

  return data as unknown;
}

function endpoint(
  action: (
    req: Request,
    res: Response,
  ) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void action(req, res).catch(next);
  };
}

projectsRouter.use(requireAuth);

projectsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const listRoutes: Array<
  [string, string]
> = [
  ['/projects', 'project.list'],
  ['/clients', 'project.client.list'],
  ['/tasks', 'task.list'],
  ['/dependencies', 'dependency.list'],
  ['/time-entries', 'time.list'],
  ['/overview', 'overview'],
  ['/audit', 'audit.list'],
];

for (
  const [path, operation]
  of listRoutes
) {
  projectsRouter.get(
    path,
    endpoint(async (req, res) => {
      res.json(
        await callDatabase(
          req,
          operation,
          queryInput(req),
        ),
      );
    }),
  );
}

const detailRoutes: Array<
  [string, string]
> = [
  ['/projects/:id', 'project.get'],
  ['/tasks/:id', 'task.get'],
];

for (
  const [path, operation]
  of detailRoutes
) {
  projectsRouter.get(
    path,
    endpoint(async (req, res) => {
      if (
        Object.keys(req.query).length > 0
      ) {
        throw new ProjectRequestError(
          400,
          'This endpoint does not accept query parameters.',
        );
      }

      res.json(
        await callDatabase(
          req,
          operation,
          {
            id: pathId(req),
          },
        ),
      );
    }),
  );
}

const createRoutes: Array<
  [string, string, number]
> = [
  ['/projects', 'project.create', 201],
  ['/tasks', 'task.create', 201],
  ['/dependencies', 'dependency.add', 201],
  ['/time-entries', 'time.manual', 201],
  ['/timers/start', 'timer.start', 200],
  [
    '/dependencies/remove',
    'dependency.remove',
    200,
  ],
];

for (
  const [path, operation, status]
  of createRoutes
) {
  projectsRouter.post(
    path,
    endpoint(async (req, res) => {
      res
        .status(status)
        .json(
          await callDatabase(
            req,
            operation,
            bodyInput(req),
          ),
        );
    }),
  );
}

const updateRoutes: Array<
  [string, string]
> = [
  ['/projects/:id', 'project.update'],
  ['/tasks/:id', 'task.update'],
  ['/tasks/:id/status', 'task.status'],
];

for (
  const [path, operation]
  of updateRoutes
) {
  projectsRouter.patch(
    path,
    endpoint(async (req, res) => {
      const body = bodyInput(req);

      if ('id' in body) {
        throw new ProjectRequestError(
          400,
          'Provide the ID in the URL only.',
        );
      }

      res.json(
        await callDatabase(
          req,
          operation,
          {
            ...body,
            id: pathId(req),
          },
        ),
      );
    }),
  );
}

const timeActions: Array<
  [string, string]
> = [
  ['/time-entries/:id/stop', 'timer.stop'],
  ['/time-entries/:id/void', 'time.void'],
];

for (
  const [path, operation]
  of timeActions
) {
  projectsRouter.post(
    path,
    endpoint(async (req, res) => {
      const body = bodyInput(req);

      if ('id' in body) {
        throw new ProjectRequestError(
          400,
          'Provide the ID in the URL only.',
        );
      }

      res.json(
        await callDatabase(
          req,
          operation,
          {
            ...body,
            id: pathId(req),
          },
        ),
      );
    }),
  );
}

projectsRouter.use(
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

    if (
      error instanceof ProjectRequestError
    ) {
      res.status(error.status).json({
        error: error.message,
      });
      return;
    }

    res.status(503).json({
      error:
        'The backend could not complete the request. Retry reads; check saved records before repeating a write.',
    });
  },
);