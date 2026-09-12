import { Router } from 'express';
import type { Request, RequestHandler } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const complianceRouter = Router();

class InputError extends Error {}

function allowedKeys(
  value: Record<string, unknown>,
  allowed: string[],
) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new InputError('The request contains unsupported fields.');
  }
}

function bodyObject(
  value: unknown,
  allowed: string[],
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new InputError('Provide a JSON object.');
  }

  const body = value as Record<string, unknown>;
  allowedKeys(body, allowed);
  return body;
}

function requiredText(value: unknown, max: number): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < 1 ||
    value.length > max
  ) {
    throw new InputError(`Required text must contain 1–${max} characters.`);
  }

  return value.trim();
}

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null;

  if (typeof value !== 'string' || value.length > max) {
    throw new InputError(`Optional text must not exceed ${max} characters.`);
  }

  return value.trim() || null;
}

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new InputError('Provide a valid integer.');
  }

  const result = Number(value);

  if (!Number.isSafeInteger(result) || result < min || result > max) {
    throw new InputError(`Integer must be between ${min} and ${max}.`);
  }

  return result;
}

function pagination(req: Request) {
  allowedKeys(req.query, ['limit', 'offset']);

  return {
    p_limit: integer(req.query.limit ?? '25', 1, 100),
    p_offset: integer(req.query.offset ?? '0', 0, 1000000),
  };
}

function optionalDate(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;

  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < '1900-01-01' ||
    value > '9999-12-31'
  ) {
    throw new InputError('Use a date in YYYY-MM-DD format.');
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new InputError('Provide a real calendar date.');
  }

  return value;
}

type RpcResult = {
  data: unknown;
  error: { code: string; message: string } | null;
};

type RpcOperation = (
  req: Request,
  client: ReturnType<typeof supabaseForUser>,
) => PromiseLike<RpcResult>;

function endpoint(
  operation: RpcOperation,
  successStatus = 200,
): RequestHandler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const match = req
      .header('authorization')
      ?.match(/^Bearer (\S+)$/i);

    if (!match) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Sign in to continue.',
        },
      });
      return;
    }

    try {
      const client = supabaseForUser(match[1]);
      const { data, error } = await operation(req, client);

      if (error) {
        const statuses: Record<string, number> = {
          PT400: 400,
          PT401: 401,
          PT403: 403,
          PT404: 404,
          PT409: 409,
        };

        const status = statuses[error.code];

        if (status) {
          res.status(status).json({
            error: {
              code: error.code,
              message: error.message,
            },
          });
          return;
        }

        if (
          ['22001', '22007', '22008', '22P02', '23514'].includes(
            error.code,
          )
        ) {
          res.status(400).json({
            error: {
              code: 'INVALID_INPUT',
              message: 'Check the submitted field values.',
            },
          });
          return;
        }

        console.error('Compliance request failed:', error.code);

        res.status(500).json({
          error: {
            code: 'COMPLIANCE_REQUEST_FAILED',
            message: 'Could not complete the compliance request.',
          },
        });
        return;
      }

      res.status(successStatus).json(data);
    } catch (error) {
      if (error instanceof InputError) {
        res.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: error.message,
          },
        });
        return;
      }

      res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'The compliance service is temporarily unavailable.',
        },
      });
    }
  };
}

// All routes below require a verified login.
complianceRouter.use(requireAuth);

complianceRouter.get(
  '/frameworks',
  endpoint((req, client) =>
    client.rpc('list_compliance_frameworks', pagination(req)),
  ),
);

complianceRouter.post(
  '/frameworks',
  endpoint((req, client) => {
    allowedKeys(req.query, []);

    const body = bodyObject(req.body, [
      'framework_name',
      'authority',
      'description',
    ]);

    return client.rpc('create_compliance_framework', {
      p_framework_name: requiredText(body.framework_name, 200),
      p_authority: optionalText(body.authority, 200),
      p_description: optionalText(body.description, 10000),
    });
  }, 201),
);

complianceRouter.get(
  '/frameworks/:frameworkId',
  endpoint((req, client) =>
    client.rpc('get_compliance_framework', {
      p_framework_id: integer(req.params.frameworkId, 1, 2147483647),
      ...pagination(req),
    }),
  ),
);

complianceRouter.post(
  '/frameworks/:frameworkId/requirements',
  endpoint((req, client) => {
    allowedKeys(req.query, []);

    const body = bodyObject(req.body, [
      'requirement_title',
      'description',
      'frequency',
      'next_due_date',
      'priority',
    ]);

    const priority = body.priority ?? 'medium';

    if (
      typeof priority !== 'string' ||
      !['low', 'medium', 'high', 'critical'].includes(priority)
    ) {
      throw new InputError('Priority must be low, medium, high or critical.');
    }

    return client.rpc('create_compliance_requirement', {
      p_framework_id: integer(req.params.frameworkId, 1, 2147483647),
      p_requirement_title: requiredText(body.requirement_title, 200),
      p_description: optionalText(body.description, 10000),
      p_frequency: optionalText(body.frequency, 50),
      p_next_due_date: optionalDate(body.next_due_date),
      p_priority: priority,
    });
  }, 201),
);