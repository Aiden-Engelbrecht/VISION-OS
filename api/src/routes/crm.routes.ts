import { Router } from 'express';

import type {
  ErrorRequestHandler,
  Request,
  RequestHandler,
} from 'express';

import { supabaseForUser } from '../lib/supabaseForUser.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const crmRouter = Router();

type JsonObject = Record<string, unknown>;

class CrmHttpError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'CrmHttpError';
    this.status = status;
  }
}

function bearerToken(req: Request): string {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match?.[1]) {
    throw new CrmHttpError(401, 'Please sign in.');
  }

  return match[1];
}

function queryInput(req: Request): JsonObject {
  const result: JsonObject = {};

  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      throw new CrmHttpError(
        400,
        `Query parameter "${key}" must have one value.`,
      );
    }

    result[key] = value;
  }

  return result;
}

function requireNoQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new CrmHttpError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function bodyInput(req: Request): JsonObject {
  const body: unknown = req.body;

  if (
    body === null ||
    typeof body !== 'object' ||
    Array.isArray(body)
  ) {
    throw new CrmHttpError(400, 'Send a JSON object.');
  }

  return body as JsonObject;
}

function pathId(req: Request): number {
  const raw = req.params.id;

  if (
    typeof raw !== 'string' ||
    !/^[1-9][0-9]{0,9}$/.test(raw)
  ) {
    throw new CrmHttpError(400, 'Invalid record ID.');
  }

  const id = Number(raw);

  if (!Number.isSafeInteger(id) || id > 2147483647) {
    throw new CrmHttpError(400, 'Invalid record ID.');
  }

  return id;
}

function addPathId(
  input: JsonObject,
  key: 'id' | 'customer_id',
  id: number,
): JsonObject {
  if (Object.prototype.hasOwnProperty.call(input, key)) {
    throw new CrmHttpError(
      400,
      `${key} must come from the URL.`,
    );
  }

  return {
    ...input,
    [key]: id,
  };
}

function databaseStatus(code: string | undefined): number {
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

async function callCrm(
  req: Request,
  operation: string,
  input: JsonObject,
): Promise<unknown> {
  const supabase = supabaseForUser(bearerToken(req));

  const { data, error } = await supabase.rpc(
    'crm_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    const status = databaseStatus(error.code);

    const message = error.code?.startsWith('PT')
      ? error.message
      : status === 400
        ? 'The submitted CRM data is invalid.'
        : status === 403
          ? 'You do not have permission for this action.'
          : status === 409
            ? 'The record changed or conflicts with existing data. Refresh before retrying.'
            : 'CRM is temporarily unavailable. Check saved data before repeating a write.';

    throw new CrmHttpError(status, message, {
      cause: error,
    });
  }

  if (data === null) {
    throw new CrmHttpError(
      502,
      'CRM returned an empty response. Check saved data before repeating a write.',
    );
  }

  return data;
}

function endpoint(
  operation: string,
  input: (req: Request) => JsonObject,
  successStatus = 200,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const data = await callCrm(
        req,
        operation,
        input(req),
      );

      res.status(successStatus).json(data);
    } catch (error: unknown) {
      next(error);
    }
  };
}

function detailInput(req: Request): JsonObject {
  requireNoQuery(req);

  return {
    id: pathId(req),
  };
}

function createInput(req: Request): JsonObject {
  requireNoQuery(req);
  return bodyInput(req);
}

function updateInput(req: Request): JsonObject {
  requireNoQuery(req);

  return addPathId(
    bodyInput(req),
    'id',
    pathId(req),
  );
}

crmRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

crmRouter.use(requireAuth);

crmRouter.get(
  '/customers',
  endpoint('customer.list', queryInput),
);

crmRouter.post(
  '/customers',
  endpoint('customer.create', createInput, 201),
);

crmRouter.get(
  '/customers/:id',
  endpoint('customer.get', detailInput),
);

crmRouter.patch(
  '/customers/:id',
  endpoint('customer.update', updateInput),
);

crmRouter.get(
  '/customers/:id/interactions',
  endpoint('interaction.list', (req) =>
    addPathId(
      queryInput(req),
      'customer_id',
      pathId(req),
    ),
  ),
);

crmRouter.post(
  '/customers/:id/interactions',
  endpoint(
    'interaction.create',
    (req) => {
      requireNoQuery(req);

      return addPathId(
        bodyInput(req),
        'customer_id',
        pathId(req),
      );
    },
    201,
  ),
);

crmRouter.get(
  '/interactions/:id',
  endpoint('interaction.get', detailInput),
);

crmRouter.patch(
  '/interactions/:id',
  endpoint('interaction.update', updateInput),
);

crmRouter.post(
  '/interactions/:id/void',
  endpoint('interaction.void', updateInput),
);

crmRouter.get(
  '/overview',
  endpoint('overview', (req) => {
    requireNoQuery(req);
    return {};
  }),
);

crmRouter.get(
  '/audit',
  endpoint('audit.list', queryInput),
);

const handleCrmError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof CrmHttpError) {
    res.status(error.status).json({
      error: error.message,
    });

    return;
  }

  res.status(502).json({
    error:
      'CRM is temporarily unavailable. Check saved data before repeating a write.',
  });
};

crmRouter.use(handleCrmError);