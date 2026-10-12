import { Router } from 'express';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const businessRouter = Router();

function getAccessToken(
  authorizationHeader: string | undefined,
): string | null {
  const match = authorizationHeader?.match(
    /^Bearer (\S+)$/i,
  );

  return match ? match[1] : null;
}

function readInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === undefined) {
    return fallback;
  }

  if (
    typeof value !== 'string' ||
    !/^\d+$/.test(value)
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isSafeInteger(number) &&
    number >= min &&
    number <= max
    ? number
    : null;
}

function readRoleFilter(
  value: unknown,
): string | null | undefined {
  if (value === undefined) {
    return null;
  }

  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.trim().length > 100
  ) {
    return undefined;
  }

  return value.trim();
}

businessRouter.post('/onboard', requireAuth, async (req, res) => {
  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message: 'Provide the business details.',
      },
    });
    return;
  }

  const { business_name, first_name, last_name } = body;

  const validText = (
    value: unknown,
    max: number,
  ): value is string =>
    typeof value === 'string' &&
    value.trim().length >= 1 &&
    value.trim().length <= max;

  if (
    !validText(business_name, 200) ||
    !validText(first_name, 100) ||
    !validText(last_name, 100)
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message:
          'Business name is required (maximum 200 characters). ' +
          'First and last name are required (maximum 100 each).',
      },
    });
    return;
  }

  const accessToken = getAccessToken(
    req.header('authorization'),
  );

  if (!accessToken) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sign in to continue.',
      },
    });
    return;
  }

  try {
    const client = supabaseForUser(accessToken);

    const { data, error } = await client.rpc(
      'onboard_business',
      {
        p_business_name: business_name.trim(),
        p_first_name: first_name.trim(),
        p_last_name: last_name.trim(),
      },
    );

    if (error) {
      if (error.code === 'PT409' || error.code === '23505') {
        res.status(409).json({
          error: {
            code: 'ONBOARDING_CONFLICT',
            message:
              'Your account or email is already linked to a business.',
          },
        });
        return;
      }

      if (error.code === 'PT400') {
        res.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message:
              'Check your business name and personal details.',
          },
        });
        return;
      }

      if (error.code === 'PT401') {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sign in to continue.',
          },
        });
        return;
      }

      if (error.code === 'PT403') {
        res.status(403).json({
          error: {
            code: 'EMAIL_NOT_CONFIRMED',
            message:
              'Confirm your email before creating a business.',
          },
        });
        return;
      }

      console.error('Business onboarding failed:', error.code);

      res.status(500).json({
        error: {
          code: 'ONBOARDING_FAILED',
          message:
            'Could not create your business. Please try again.',
        },
      });
      return;
    }

    res.status(201).json(data);
  } catch {
    res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'The business service is temporarily unavailable.',
      },
    });
  }
});

businessRouter.get('/context', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  const accessToken = getAccessToken(
    req.header('authorization'),
  );

  if (!accessToken) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sign in to continue.',
      },
    });
    return;
  }

  try {
    const client = supabaseForUser(accessToken);

    const { data, error } = await client.rpc(
      'get_business_context',
    );

    if (error) {
      if (error.code === 'PT401') {
        res.status(401).json({
          error: {
            code: 'UNAUTHORIZED',
            message: 'Sign in to continue.',
          },
        });
        return;
      }

      if (error.code === 'PT403') {
        res.status(403).json({
          error: {
            code: 'BUSINESS_ACCESS_DISABLED',
            message:
              'Your account or business is inactive. Contact your administrator.',
          },
        });
        return;
      }

      console.error('Business context failed:', error.code);

      res.status(500).json({
        error: {
          code: 'BUSINESS_CONTEXT_FAILED',
          message:
            'Could not load your business details.',
        },
      });
      return;
    }

    res.status(200).json(data);
  } catch {
    res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'The business service is temporarily unavailable.',
      },
    });
  }
});

businessRouter.get('/members', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  const allowedParameters = new Set([
    'limit',
    'offset',
    'role',
  ]);

  if (
    Object.keys(req.query).some(
      (key) => !allowedParameters.has(key),
    )
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_QUERY',
        message: 'Only limit, offset and role are supported.',
      },
    });
    return;
  }

  const limit = readInteger(req.query.limit, 25, 1, 100);
  const offset = readInteger(req.query.offset, 0, 0, 1000000);
  const role = readRoleFilter(req.query.role);

  if (
    limit === null ||
    offset === null ||
    role === undefined
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_QUERY',
        message:
          'Limit must be 1–100, offset must be 0–1000000, and role must be valid.',
      },
    });
    return;
  }

  const accessToken = getAccessToken(
    req.header('authorization'),
  );

  if (!accessToken) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Sign in to continue.',
      },
    });
    return;
  }

  try {
    const client = supabaseForUser(accessToken);

    const { data, error } = await client.rpc(
      'get_business_members',
      {
        p_limit: limit,
        p_offset: offset,
        p_role_name: role,
      },
    );

    if (error) {
      const statuses: Record<string, number> = {
        PT400: 400,
        PT401: 401,
        PT403: 403,
      };

      const status = statuses[error.code];

      if (status) {
        res.status(status).json({
          error: {
            code:
              status === 403
                ? 'FORBIDDEN'
                : 'REQUEST_REJECTED',
            message: error.message,
          },
        });
        return;
      }

      console.error(
        'Business members request failed:',
        error.code,
      );

      res.status(500).json({
        error: {
          code: 'MEMBERS_REQUEST_FAILED',
          message: 'Could not load business users.',
        },
      });
      return;
    }

    res.status(200).json(data);
  } catch {
    res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'The business service is temporarily unavailable.',
      },
    });
  }
});