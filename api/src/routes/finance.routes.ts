import { Router } from 'express';

import type {
  ErrorRequestHandler,
  Request,
  RequestHandler,
} from 'express';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const financeRouter = Router();

type Input = Record<string, unknown>;

class FinanceError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'FinanceError';
    this.status = status;
  }
}

function token(req: Request): string {
  const match = req
    .get('authorization')
    ?.match(/^Bearer\s+(\S+)$/i);

  if (!match?.[1]) {
    throw new FinanceError(401, 'Please sign in.');
  }

  return match[1];
}

function query(req: Request): Input {
  const input: Input = {};

  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      throw new FinanceError(
        400,
        `Query parameter "${key}" must have one value.`,
      );
    }

    input[key] = value;
  }

  return input;
}

function noQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new FinanceError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function body(req: Request): Input {
  noQuery(req);

  const value: unknown = req.body;

  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new FinanceError(400, 'Send a JSON object.');
  }

  return value as Input;
}

function id(req: Request): number {
  const raw = req.params.id;

  if (
    typeof raw !== 'string' ||
    !/^[1-9][0-9]{0,9}$/.test(raw)
  ) {
    throw new FinanceError(400, 'Invalid record ID.');
  }

  const value = Number(raw);

  if (
    !Number.isSafeInteger(value) ||
    value > 2147483647
  ) {
    throw new FinanceError(400, 'Invalid record ID.');
  }

  return value;
}

function mutationInput(req: Request): Input {
  const input = body(req);

  if (Object.prototype.hasOwnProperty.call(input, 'id')) {
    throw new FinanceError(
      400,
      'The record ID must come from the URL.',
    );
  }

  return {
    ...input,
    id: id(req),
  };
}

function errorStatus(code: string | undefined): number {
  switch (code) {
    case 'PT400':
      return 400;

    case 'PT401':
      return 401;

    case 'PT403':
    case '42501':
      return 403;

    case 'PT404':
      return 404;

    case 'PT409':
    case '23505':
    case '40001':
    case '40P01':
      return 409;

    case '23502':
    case '23503':
    case '23514':
    case '22003':
    case '22007':
    case '22008':
    case '22P02':
      return 400;

    default:
      return 502;
  }
}

function endpoint(
  operation: string,
  input: (req: Request) => Input,
  successStatus = 200,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const client = supabaseForUser(token(req));

      const { data, error } = await client.rpc(
        'finance_workspace',
        {
          p_operation: operation,
          p_input: input(req),
        },
      );

      if (error) {
        const status = errorStatus(error.code);

        const message = error.code?.startsWith('PT')
          ? error.message
          : status === 400
            ? 'The finance data is invalid.'
            : status === 403
              ? 'You do not have permission for this action.'
              : status === 409
                ? 'The record changed or conflicts with saved data. Refresh before retrying.'
                : 'Finance is temporarily unavailable. Check saved records before repeating a change.';

        throw new FinanceError(status, message, {
          cause: error,
        });
      }

      if (
        data === null ||
        typeof data !== 'object' ||
        Array.isArray(data)
      ) {
        throw new FinanceError(
          502,
          'Finance returned an unexpected response. Check saved records before repeating a change.',
        );
      }

      const replayed =
        (data as Record<string, unknown>).replayed === true;

      res
        .status(
          successStatus === 201 && replayed
            ? 200
            : successStatus,
        )
        .json(data);
    } catch (error: unknown) {
      next(error);
    }
  };
}

financeRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

financeRouter.use(requireAuth);

financeRouter.get(
  '/options',
  endpoint('options', query),
);

financeRouter.get(
  '/transactions',
  endpoint('list', query),
);

financeRouter.get(
  '/invoices',
  endpoint('list', (req) => {
    const input = query(req);

    if ('kind' in input) {
      throw new FinanceError(
        400,
        'The invoices endpoint already selects invoice records.',
      );
    }

    return {
      ...input,
      kind: 'invoice',
    };
  }),
);

financeRouter.get(
  '/transactions/:id',
  endpoint('detail', (req) => {
    noQuery(req);

    return {
      id: id(req),
    };
  }),
);

financeRouter.post(
  '/invoices',
  endpoint('invoice.create', body, 201),
);

financeRouter.patch(
  '/invoices/:id',
  endpoint('invoice.update', mutationInput),
);

financeRouter.post(
  '/invoices/:id/issue',
  endpoint('invoice.issue', mutationInput),
);

financeRouter.post(
  '/payments',
  endpoint('payment.create', body, 201),
);

financeRouter.post(
  '/cash',
  endpoint('cash.create', body, 201),
);

financeRouter.post(
  '/transactions/:id/void',
  endpoint('void', mutationInput),
);

financeRouter.get(
  '/overview',
  endpoint('overview', query),
);

financeRouter.get(
  '/audit',
  endpoint('audit', query),
);

const handleFinanceError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof FinanceError) {
    res.status(error.status).json({
      error: error.message,
    });

    return;
  }

  res.status(502).json({
    error:
      'Finance is temporarily unavailable. Check saved records before repeating a change.',
  });
};

financeRouter.use(handleFinanceError);