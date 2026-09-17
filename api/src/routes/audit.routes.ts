import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

class InputError extends Error {}

const entities = [
  'compliance_framework',
  'compliance_requirement',
  'compliance_check',
  'corrective_action',
];

const actions = ['CREATE', 'UPDATE', 'DELETE'];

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
    throw new InputError(`${name} is outside the allowed range.`);
  }

  return parsed;
}

function optionalChoice(
  value: unknown,
  choices: string[],
  name: string,
): string | null {
  if (value === undefined) return null;

  if (typeof value !== 'string' || !choices.includes(value)) {
    throw new InputError(`Invalid ${name}.`);
  }

  return value;
}

export const auditRouter = Router();

auditRouter.get('/', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  const match = /^Bearer (\S+)$/i.exec(
    req.get('Authorization') ?? '',
  );

  if (!match) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const allowed = [
      'limit',
      'offset',
      'entity_name',
      'entity_id',
      'action',
    ];

    const unexpected = Object.keys(req.query).find(
      (key) => !allowed.includes(key),
    );

    if (unexpected) {
      throw new InputError(`Unexpected query parameter: ${unexpected}.`);
    }

    const limit =
      req.query.limit === undefined
        ? 25
        : integer(req.query.limit, 1, 100, 'Limit');

    const offset =
      req.query.offset === undefined
        ? 0
        : integer(req.query.offset, 0, 1000000, 'Offset');

    const entityName = optionalChoice(
      req.query.entity_name,
      entities,
      'entity name',
    );

    const action = optionalChoice(
      req.query.action,
      actions,
      'action',
    );

    let entityId: string | null = null;

    if (req.query.entity_id !== undefined) {
      if (!entityName) {
        throw new InputError(
          'entity_name is required when filtering by entity_id.',
        );
      }

      entityId = String(
        integer(
          req.query.entity_id,
          1,
          2147483647,
          'Entity ID',
        ),
      );
    }

    const client = supabaseForUser(match[1]);

    const { data, error } = await client.rpc('list_audit_events', {
      p_limit: limit,
      p_offset: offset,
      p_entity_name: entityName,
      p_entity_id: entityId,
      p_action: action,
    });

    if (error) {
      const statuses: Record<string, number> = {
        PT400: 400,
        PT401: 401,
        PT403: 403,
      };

      const status = statuses[error.code];

      if (status) {
        res.status(status).json({
          error: error.message,
          code: error.code,
        });
        return;
      }

      console.error('Audit read database error:', error.code);

      res.status(500).json({
        error: 'Audit events could not be loaded.',
      });
      return;
    }

    res.status(200).json(data);
  } catch (error) {
    if (error instanceof InputError) {
      res.status(400).json({ error: error.message });
      return;
    }

    res.status(503).json({
      error: 'The audit service is temporarily unavailable.',
    });
  }
});