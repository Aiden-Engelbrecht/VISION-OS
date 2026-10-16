import { Router } from 'express';

import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import { supabaseForUser } from '../lib/supabaseForUser.js';

import {
  compileOwnerSubmissionPackage,
  VerificationPackageError,
} from '../services/verificationPackage.service.js';

import { requireAuth } from '../middleware/requireAuth.js';

export const verificationHubRouter = Router();

class VerificationHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'VerificationHubError';
  }
}

function object(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function token(req: Request): string {
  const value = req.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(value);

  if (!match?.[1]) {
    throw new VerificationHubError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function client(req: Request) {
  return supabaseForUser(token(req));
}

function id(req: Request): number {
  const value = req.params.id;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new VerificationHubError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function body(req: Request): Record<string, unknown> {
  if (!object(req.body)) {
    throw new VerificationHubError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function query(req: Request): Record<string, unknown> {
  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      throw new VerificationHubError(
        400,
        'Query parameters must be single values.',
      );
    }

    output[key] = value;
  }

  return output;
}

function noQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new VerificationHubError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function statusFor(code: string | undefined): number {
  if (
    code === 'PT400' ||
    code === '22001' ||
    code === '22007' ||
    code === '22008' ||
    code === '22P02' ||
    code === '23514'
  ) {
    return 400;
  }

  if (code === 'PT401') return 401;
  if (code === 'PT403' || code === '42501') return 403;
  if (code === 'PT404') return 404;
  if (code === 'PT409' || code === '23505') return 409;

  return 502;
}

async function rpc(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await client(req).rpc(
    'verification_hub_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    throw new VerificationHubError(
      statusFor(error.code),
      error.code?.startsWith('PT')
        ? error.message
        : 'Verification Hub is temporarily unavailable.',
    );
  }

  return data;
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

verificationHubRouter.use(requireAuth);

verificationHubRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

verificationHubRouter.get(
  '/schemes',
  endpoint(async (req, res) => {
    if (Object.keys(req.query).length > 0) {
      throw new VerificationHubError(
        400,
        'This endpoint does not accept query parameters.',
      );
    }

    res.json(
      await rpc(req, 'scheme.list', {}),
    );
  }),
);

verificationHubRouter.post(
  '/schemes',
  endpoint(async (req, res) => {
    noQuery(req);

    res.status(201).json(
      await rpc(req, 'scheme.create', body(req)),
    );
  }),
);

verificationHubRouter.get(
  '/schemes/:id/readiness',
  endpoint(async (req, res) => {
    if (Object.keys(req.query).length > 0) {
      throw new VerificationHubError(
        400,
        'This endpoint does not accept query parameters.',
      );
    }

    res.json(
      await rpc(req, 'readiness.get', {
        scheme_id: id(req),
      }),
    );
  }),
);

verificationHubRouter.get(
  '/submissions',
  endpoint(async (req, res) => {
    res.json(
      await rpc(
        req,
        'submission.list',
        query(req),
      ),
    );
  }),
);

verificationHubRouter.post(
  '/submissions',
  endpoint(async (req, res) => {
    noQuery(req);

    res.status(201).json(
      await rpc(
        req,
        'submission.create',
        body(req),
      ),
    );
  }),
);

verificationHubRouter.get(
  '/submissions/:id',
  endpoint(async (req, res) => {
    if (Object.keys(req.query).length > 0) {
      throw new VerificationHubError(
        400,
        'This endpoint does not accept query parameters.',
      );
    }

    res.json(
      await rpc(req, 'submission.get', {
        id: id(req),
      }),
    );
  }),
);

verificationHubRouter.post(
  '/submissions/:id/submit',
  endpoint(async (req, res) => {
    noQuery(req);

    const submissionId = id(req);
    const input = body(req);

    const result = await rpc(
      req,
      'submission.submit',
      {
        ...input,
        id: submissionId,
      },
    );

    if (!object(result)) {
      throw new VerificationHubError(
        502,
        'Verification Hub returned an unexpected response.',
      );
    }

    try {
      const packageArtifact =
        await compileOwnerSubmissionPackage(
          token(req),
          submissionId,
        );

      res.json({
        ...result,
        package: {
          status: 'ready',
          ...packageArtifact,
        },
      });
    } catch (error) {
      const packageMessage =
        error instanceof VerificationPackageError
          ? error.message
          : 'Your submission was saved, but its package could not be prepared yet.';

      res.status(202).json({
        ...result,
        package: {
          status: 'unavailable',
          message: packageMessage,
        },
      });
    }
  }),
);

verificationHubRouter.use(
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

    if (error instanceof VerificationHubError) {
      res.status(error.status).json({
        error: error.message,
      });
      return;
    }

    res.status(503).json({
      error:
        'Verification Hub is temporarily unavailable.',
    });
  },
);