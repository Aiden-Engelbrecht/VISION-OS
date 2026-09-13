import {
  Router,
  type Request,
  type RequestHandler,
} from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

class InputError extends Error {}

function integer(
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
    throw new InputError(
      `${name} must be between ${minimum} and ${maximum}.`,
    );
  }

  return parsed;
}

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

function assessmentBody(value: unknown) {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new InputError('A JSON object is required.');
  }

  const body = value as Record<string, unknown>;

  allowKeys(body, ['compliance_status', 'findings']);

  if (
    typeof body.compliance_status !== 'string' ||
    ![
      'compliant',
      'partially_compliant',
      'non_compliant',
    ].includes(body.compliance_status)
  ) {
    throw new InputError('Select a valid compliance status.');
  }

  if (
    typeof body.findings !== 'string' ||
    body.findings.trim().length < 1 ||
    body.findings.trim().length > 10000
  ) {
    throw new InputError(
      'Findings must contain 1 to 10000 characters.',
    );
  }

  return {
    compliance_status: body.compliance_status,
    findings: body.findings.trim(),
  };
}

type RpcResult = {
  data: unknown;
  error: {
    code: string;
    message: string;
  } | null;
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

        const status = statuses[error.code];

        if (status) {
          res.status(status).json({
            error: error.message,
            code: error.code,
          });
          return;
        }

        if (
          ['22001', '22P02', '23514'].includes(error.code)
        ) {
          res.status(400).json({
            error: 'The assessment contains invalid values.',
          });
          return;
        }

        console.error(
          'Compliance checks database error:',
          error.code,
        );

        res.status(500).json({
          error: 'The assessment request could not be completed.',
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
        error: 'The assessment service is temporarily unavailable.',
      });
    }
  };
}

export const complianceChecksRouter = Router();

complianceChecksRouter.get(
  '/requirements/:requirementId/checks',
  requireAuth,
  endpoint((req, client) => {
    allowKeys(req.query, ['limit', 'offset']);

    const requirementId = integer(
      req.params.requirementId,
      1,
      2147483647,
      'Requirement ID',
    );

    const limit =
      req.query.limit === undefined
        ? 25
        : integer(req.query.limit, 1, 100, 'Limit');

    const offset =
      req.query.offset === undefined
        ? 0
        : integer(req.query.offset, 0, 1000000, 'Offset');

    return client.rpc('list_compliance_checks', {
      p_requirement_id: requirementId,
      p_limit: limit,
      p_offset: offset,
    });
  }),
);

complianceChecksRouter.post(
  '/requirements/:requirementId/checks',
  requireAuth,
  endpoint((req, client) => {
    allowKeys(req.query, []);

    const requirementId = integer(
      req.params.requirementId,
      1,
      2147483647,
      'Requirement ID',
    );

    const body = assessmentBody(req.body);

    return client.rpc('record_compliance_check', {
      p_requirement_id: requirementId,
      p_compliance_status: body.compliance_status,
      p_findings: body.findings,
    });
  }, 201),
);