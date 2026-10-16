import { Router } from 'express';

import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import { supabaseForUser } from '../lib/supabaseForUser.js';
import { requireAuth } from '../middleware/requireAuth.js';

import {
  compileOwnerSubmissionPackage,
  VerificationPackageError,
} from '../services/verificationPackage.service.js';

export const verificationCorrectiveRouter =
  Router();

class VerificationCorrectiveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name =
      'VerificationCorrectiveError';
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

function token(
  req: Request,
): string {
  const value =
    req.get('authorization') ?? '';

  const match =
    /^Bearer\s+(\S+)$/i.exec(value);

  if (!match?.[1]) {
    throw new VerificationCorrectiveError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function client(
  req: Request,
) {
  return supabaseForUser(
    token(req),
  );
}

function id(
  req: Request,
  name:
    | 'submissionId'
    | 'actionId',
): number {
  const value =
    req.params[name];

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new VerificationCorrectiveError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function body(
  req: Request,
): Record<string, unknown> {
  if (!object(req.body)) {
    throw new VerificationCorrectiveError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function noQuery(
  req: Request,
): void {
  if (
    Object.keys(req.query).length >
    0
  ) {
    throw new VerificationCorrectiveError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function exactFields(
  value:
    Record<string, unknown>,
  allowed: string[],
): void {
  const unexpected =
    Object.keys(value).find(
      (key) =>
        !allowed.includes(key),
    );

  if (unexpected) {
    throw new VerificationCorrectiveError(
      400,
      `Unexpected field: ${unexpected}.`,
    );
  }
}

function status(
  value: unknown,
): string {
  if (
    typeof value !== 'string' ||
    ![
      'open',
      'in_progress',
      'completed',
    ].includes(value)
  ) {
    throw new VerificationCorrectiveError(
      400,
      'Invalid corrective action status.',
    );
  }

  return value;
}

function declaration(
  value: unknown,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < 20 ||
    value.trim().length > 5000
  ) {
    throw new VerificationCorrectiveError(
      400,
      'Declaration must contain 20 to 5000 characters.',
    );
  }

  return value.trim();
}

function statusFor(
  code: string | undefined,
): number {
  if (code === 'PT400') {
    return 400;
  }

  if (code === 'PT401') {
    return 401;
  }

  if (
    code === 'PT403' ||
    code === '42501'
  ) {
    return 403;
  }

  if (code === 'PT404') {
    return 404;
  }

  if (
    code === 'PT409' ||
    code === '23505'
  ) {
    return 409;
  }

  return 502;
}

async function rpc(
  req: Request,
  operation: string,
  input:
    Record<string, unknown>,
): Promise<unknown> {
  const {
    data,
    error,
  } = await client(req).rpc(
    'verification_corrective_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    throw new VerificationCorrectiveError(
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
  return (
    req,
    res,
    next,
  ) => {
    void handler(
      req,
      res,
    ).catch(next);
  };
}

verificationCorrectiveRouter.use(
  requireAuth,
);

verificationCorrectiveRouter.use(
  (
    _req,
    res,
    next,
  ) => {
    res.set(
      'Cache-Control',
      'no-store',
    );

    next();
  },
);

verificationCorrectiveRouter.get(
  '/submissions/:submissionId/feedback',
  endpoint(async (req, res) => {
    noQuery(req);

    res.json(
      await rpc(
        req,
        'submission.feedback',
        {
          id: id(
            req,
            'submissionId',
          ),
        },
      ),
    );
  }),
);

verificationCorrectiveRouter.patch(
  '/corrective-actions/:actionId',
  endpoint(async (req, res) => {
    noQuery(req);

    const input =
      body(req);

    exactFields(
      input,
      [
        'status',
        'expected_status',
      ],
    );

    res.json(
      await rpc(
        req,
        'action.update',
        {
          id: id(
            req,
            'actionId',
          ),
          status: status(
            input.status,
          ),
          expected_status:
            status(
              input.expected_status,
            ),
        },
      ),
    );
  }),
);

verificationCorrectiveRouter.post(
  '/submissions/:submissionId/resubmit',
  endpoint(async (req, res) => {
    noQuery(req);

    const input =
      body(req);

    exactFields(
      input,
      ['declaration'],
    );

    const submissionId =
      id(
        req,
        'submissionId',
      );

    const result =
      await rpc(
        req,
        'submission.resubmit',
        {
          id: submissionId,
          declaration:
            declaration(
              input.declaration,
            ),
        },
      );

    if (!object(result)) {
      throw new VerificationCorrectiveError(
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
        error instanceof
        VerificationPackageError
          ? error.message
          : 'Your resubmission was saved, but its package could not be prepared yet.';

      res.status(202).json({
        ...result,
        package: {
          status:
            'unavailable',
          message:
            packageMessage,
        },
      });
    }
  }),
);

verificationCorrectiveRouter.use(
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
      error instanceof
      VerificationCorrectiveError
    ) {
      res
        .status(error.status)
        .json({
          error:
            error.message,
        });

      return;
    }

    res.status(503).json({
      error:
        'Verification Hub is temporarily unavailable.',
    });
  },
);