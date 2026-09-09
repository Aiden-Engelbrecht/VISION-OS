import { Router } from 'express';
import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const businessRouter = Router();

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

  const validText = (value: unknown, max: number): value is string =>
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

    const { data, error } = await client.rpc('onboard_business', {
      p_business_name: business_name.trim(),
      p_first_name: first_name.trim(),
      p_last_name: last_name.trim(),
    });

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
            message: 'Check your business name and personal details.',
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
            message: 'Confirm your email before creating a business.',
          },
        });
        return;
      }

      // Log an error code, not tokens or personal form data.
      console.error('Business onboarding failed:', error.code);

      res.status(500).json({
        error: {
          code: 'ONBOARDING_FAILED',
          message: 'Could not create your business. Please try again.',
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
          message: 'Could not load your business details.',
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