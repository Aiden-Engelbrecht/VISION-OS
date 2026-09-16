import {
  Router,
  type Request,
  type RequestHandler,
} from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

class InputError extends Error {}

function allowKeys(
  value: Record<string, unknown>,
  allowed: string[],
) {
  const unexpected = Object.keys(value).find(
    (key) => !allowed.includes(key),
  );

  if (unexpected) {
    throw new InputError(`Unexpected field: ${unexpected}.`);
  }
}

function bodyObject(value: unknown, allowed: string[]) {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new InputError('A JSON object is required.');
  }

  const body = value as Record<string, unknown>;
  allowKeys(body, allowed);
  return body;
}

function bodyId(value: unknown, name: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 2147483647
  ) {
    throw new InputError(`${name} must be a valid integer ID.`);
  }

  return value;
}

function queryInteger(
  value: unknown,
  minimum: number,
  maximum: number,
  name: string,
): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) {
    throw new InputError(`${name} must be a whole number.`);
  }

  const parsed = Number(value);

  if (
    !Number.isSafeInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new InputError(`${name} is outside the allowed range.`);
  }

  return parsed;
}

function title(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < 1 ||
    value.trim().length > 200
  ) {
    throw new InputError('Title must contain 1 to 200 characters.');
  }

  return value.trim();
}

function description(value: unknown): string | null {
  if (value === undefined || value === null) return null;

  if (typeof value !== 'string' || value.length > 10000) {
    throw new InputError('Description must not exceed 10000 characters.');
  }

  return value.trim() || null;
}

function dueDate(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < '1900-01-01' ||
    value > '9999-12-31'
  ) {
    throw new InputError('Due date must be a valid YYYY-MM-DD date.');
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new InputError('Due date is not a real calendar date.');
  }

  return value;
}

function status(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !['open', 'in_progress', 'completed'].includes(value)
  ) {
    throw new InputError('Invalid action status.');
  }

  return value;
}

type RpcResult = {
  data: unknown;
  error: { code: string; message: string } | null;
};

type Operation = (
  req: Request,
  client: ReturnType<typeof supabaseForUser>,
) => PromiseLike<RpcResult>;

function endpoint(
  operation: Operation,
  successStatus = 200,
): RequestHandler {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const match = /^Bearer (\S+)$/i.exec(
      req.get('Authorization') ?? '',
    );

    if (!match) {
      res.status(401).json({ error: 'Authentication required.' });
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

        const httpStatus = statuses[error.code];

        if (httpStatus) {
          res.status(httpStatus).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (
          ['22001', '22007', '22008', '22P02', '23514'].includes(
            error.code,
          )
        ) {
          res.status(400).json({
            error: 'The action contains invalid values.',
          });
          return;
        }

        console.error('Corrective action database error:', error.code);

        res.status(500).json({
          error: 'The corrective action request could not be completed.',
        });
        return;
      }

      res.status(successStatus).json(data);
    } catch (error) {
      if (error instanceof InputError) {
        res.status(400).json({ error: error.message });
        return;
      }

      res.status(503).json({
        error: 'The corrective action service is temporarily unavailable.',
      });
    }
  };
}

export const correctiveActionsRouter = Router();

correctiveActionsRouter.use(requireAuth);

correctiveActionsRouter.get(
  '/',
  endpoint((req, client) => {
    allowKeys(req.query, ['limit', 'offset']);

    const limit =
      req.query.limit === undefined
        ? 25
        : queryInteger(req.query.limit, 1, 100, 'Limit');

    const offset =
      req.query.offset === undefined
        ? 0
        : queryInteger(req.query.offset, 0, 1000000, 'Offset');

    return client.rpc('list_corrective_actions', {
      p_limit: limit,
      p_offset: offset,
    });
  }),
);

correctiveActionsRouter.post(
  '/',
  endpoint((req, client) => {
    allowKeys(req.query, []);

    const body = bodyObject(req.body, [
      'check_id',
      'assigned_user_id',
      'action_title',
      'description',
      'due_date',
    ]);

    return client.rpc('create_corrective_action', {
      p_check_id: bodyId(body.check_id, 'Assessment ID'),
      p_assigned_user_id: bodyId(
        body.assigned_user_id,
        'Assignee ID',
      ),
      p_action_title: title(body.action_title),
      p_description: description(body.description),
      p_due_date: dueDate(body.due_date),
    });
  }, 201),
);

correctiveActionsRouter.patch(
  '/:actionId/status',
  endpoint((req, client) => {
    allowKeys(req.query, []);

    const body = bodyObject(req.body, [
      'status',
      'expected_status',
    ]);

    return client.rpc('update_corrective_action_status', {
      p_action_id: queryInteger(
        req.params.actionId,
        1,
        2147483647,
        'Action ID',
      ),
      p_status: status(body.status),
      p_expected_status: status(body.expected_status),
    });
  }),
);