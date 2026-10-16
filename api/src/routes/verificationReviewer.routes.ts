import {
  Router,
} from 'express';

import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import {
  supabaseForUser,
} from '../lib/supabaseForUser.js';

import {
  requireAuth,
} from '../middleware/requireAuth.js';

import {
  compileReviewerDecisionLetter,
  VerificationDecisionLetterError,
} from '../services/verificationDecisionLetter.service.js';

import {
  downloadReviewerCorrectiveEvidence,
  listReviewerCorrectiveEvidence,
  ReviewerCorrectiveEvidenceError,
} from '../services/reviewerCorrectiveEvidence.service.js';

import {
  downloadReviewerEvidence,
  listReviewerEvidence,
  ReviewerEvidenceError,
} from '../services/reviewerEvidence.service.js';

import {
  downloadReviewerSubmissionPackage,
  ReviewerVerificationPackageError,
} from '../services/reviewerVerificationPackage.service.js';

export const verificationReviewerRouter =
  Router();

class VerificationReviewerError
  extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);

    this.name =
      'VerificationReviewerError';
  }
}

function object(
  value: unknown,
): value is Record<
  string,
  unknown
> {
  return (
    typeof value ===
      'object' &&
    value !== null &&
    !Array.isArray(
      value,
    )
  );
}

function token(
  req: Request,
): string {
  const value =
    req.get(
      'authorization',
    ) ?? '';

  const match =
    /^Bearer\s+(\S+)$/i.exec(
      value,
    );

  if (!match?.[1]) {
    throw new VerificationReviewerError(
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

function pathId(
  req: Request,
  name:
    | 'id'
    | 'evidenceId',
): number {
  const value =
    req.params[name];

  if (
    typeof value !==
      'string' ||
    !/^[1-9]\d*$/.test(
      value,
    ) ||
    Number(value) >
      2147483647
  ) {
    throw new VerificationReviewerError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function body(
  req: Request,
): Record<
  string,
  unknown
> {
  if (
    !object(
      req.body,
    )
  ) {
    throw new VerificationReviewerError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function query(
  req: Request,
): Record<
  string,
  unknown
> {
  const output:
    Record<
      string,
      unknown
    > = {};

  for (
    const [
      key,
      value,
    ] of Object.entries(
      req.query,
    )
  ) {
    if (
      typeof value !==
      'string'
    ) {
      throw new VerificationReviewerError(
        400,
        'Query parameters must be single values.',
      );
    }

    output[key] =
      value;
  }

  return output;
}

function noQuery(
  req: Request,
): void {
  if (
    Object.keys(
      req.query,
    ).length > 0
  ) {
    throw new VerificationReviewerError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function statusFor(
  code:
    | string
    | undefined,
): number {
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

  if (
    code === 'PT401'
  ) {
    return 401;
  }

  if (
    code === 'PT403' ||
    code === '42501'
  ) {
    return 403;
  }

  if (
    code === 'PT404'
  ) {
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
    Record<
      string,
      unknown
    >,
): Promise<unknown> {
  const {
    data,
    error,
  } =
    await client(
      req,
    ).rpc(
      'verification_reviewer_workspace',
      {
        p_operation:
          operation,
        p_input:
          input,
      },
    );

  if (error) {
    throw new VerificationReviewerError(
      statusFor(
        error.code,
      ),
      error.code?.startsWith(
        'PT',
      )
        ? error.message
        : 'Reviewer Console is temporarily unavailable.',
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
    ).catch(
      next,
    );
  };
}

function contentDispositionFileName(
  name: string,
): string {
  return encodeURIComponent(
    name,
  ).replace(
    /[!'()*]/g,
    (
      character,
    ) =>
      `%${character
        .charCodeAt(
          0,
        )
        .toString(
          16,
        )
        .toUpperCase()}`,
  );
}

function sendDownload(
  res: Response,
  input: {
    fileName:
      string;
    fileType:
      string;
    bytes:
      Buffer;
    fallbackName:
      string;
  },
): void {
  res.set(
    'Content-Type',
    input.fileType,
  );

  res.set(
    'Content-Disposition',
    `attachment; filename="${input.fallbackName}"; filename*=UTF-8''${contentDispositionFileName(
      input.fileName,
    )}`,
  );

  res.set(
    'X-Content-Type-Options',
    'nosniff',
  );

  res.send(
    input.bytes,
  );
}

verificationReviewerRouter.use(
  requireAuth,
);

verificationReviewerRouter.use(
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

verificationReviewerRouter.get(
  '/queue',
  endpoint(
    async (
      req,
      res,
    ) => {
      res.json(
        await rpc(
          req,
          'queue.list',
          query(req),
        ),
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      res.json(
        await rpc(
          req,
          'submission.get',
          {
            id:
              pathId(
                req,
                'id',
              ),
          },
        ),
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id/package/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadReviewerSubmissionPackage(
          token(req),
          pathId(
            req,
            'id',
          ),
        );

      sendDownload(
        res,
        {
          fileName:
            result.artifact
              .file_name,
          fileType:
            'application/pdf',
          bytes:
            result.bytes,
          fallbackName:
            'verification-package.pdf',
        },
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id/evidence',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      res.json(
        await listReviewerEvidence(
          token(req),
          pathId(
            req,
            'id',
          ),
        ),
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id/evidence/:evidenceId/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadReviewerEvidence(
          token(req),
          pathId(
            req,
            'id',
          ),
          pathId(
            req,
            'evidenceId',
          ),
        );

      sendDownload(
        res,
        {
          fileName:
            result.evidence
              .file_name,
          fileType:
            result.evidence
              .file_type,
          bytes:
            result.bytes,
          fallbackName:
            'verification-evidence',
        },
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id/corrective-evidence',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      res.json(
        await listReviewerCorrectiveEvidence(
          token(req),
          pathId(
            req,
            'id',
          ),
        ),
      );
    },
  ),
);

verificationReviewerRouter.get(
  '/submissions/:id/corrective-evidence/:evidenceId/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadReviewerCorrectiveEvidence(
          token(req),
          pathId(
            req,
            'id',
          ),
          pathId(
            req,
            'evidenceId',
          ),
        );

      sendDownload(
        res,
        {
          fileName:
            result.evidence
              .file_name,
          fileType:
            result.evidence
              .file_type,
          bytes:
            result.bytes,
          fallbackName:
            'corrective-evidence',
        },
      );
    },
  ),
);

verificationReviewerRouter.post(
  '/submissions/:id/start',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      res.json(
        await rpc(
          req,
          'review.start',
          {
            ...body(
              req,
            ),
            id:
              pathId(
                req,
                'id',
              ),
          },
        ),
      );
    },
  ),
);

verificationReviewerRouter.post(
  '/submissions/:id/decision',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const submissionId =
        pathId(
          req,
          'id',
        );

      const result =
        await rpc(
          req,
          'review.decide',
          {
            ...body(
              req,
            ),
            id:
              submissionId,
          },
        );

      if (
        !object(
          result,
        )
      ) {
        throw new VerificationReviewerError(
          502,
          'Reviewer Console returned an unexpected response.',
        );
      }

      try {
        const letter =
          await compileReviewerDecisionLetter(
            token(req),
            submissionId,
          );

        res.json({
          ...result,

          decision_letter: {
            status:
              'ready',
            ...letter,
          },
        });
      } catch (error) {
        const message =
          error instanceof
          VerificationDecisionLetterError
            ? error.message
            : 'The decision was saved, but its document could not be prepared yet.';

        res
          .status(202)
          .json({
            ...result,

            decision_letter: {
              status:
                'unavailable',
              message,
            },
          });
      }
    },
  ),
);

verificationReviewerRouter.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    if (
      res.headersSent
    ) {
      next(error);
      return;
    }

    if (
      error instanceof
        VerificationReviewerError ||
      error instanceof
        ReviewerVerificationPackageError ||
      error instanceof
        VerificationDecisionLetterError ||
      error instanceof
        ReviewerEvidenceError ||
      error instanceof
        ReviewerCorrectiveEvidenceError
    ) {
      res
        .status(
          error.status,
        )
        .json({
          error:
            error.message,
        });

      return;
    }

    res.status(503).json({
      error:
        'Reviewer Console is temporarily unavailable.',
    });
  },
);