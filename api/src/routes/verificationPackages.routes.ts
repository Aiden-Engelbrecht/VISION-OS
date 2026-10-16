import { Router } from 'express';

import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import { requireAuth } from '../middleware/requireAuth.js';

import {
  downloadOwnerDecisionLetter,
  VerificationDecisionLetterError,
} from '../services/verificationDecisionLetter.service.js';

import {
  compileOwnerSubmissionPackage,
  downloadOwnerSubmissionPackage,
  VerificationPackageError,
} from '../services/verificationPackage.service.js';

export const verificationPackagesRouter =
  Router();

function token(
  req: Request,
): string {
  const value =
    req.get('authorization') ??
    '';

  const match =
    /^Bearer\s+(\S+)$/i.exec(
      value,
    );

  if (!match?.[1]) {
    throw new VerificationPackageError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function id(
  req: Request,
): number {
  const value =
    req.params.id;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) >
      2147483647
  ) {
    throw new VerificationPackageError(
      400,
      'Invalid submission ID.',
    );
  }

  return Number(value);
}

function noQuery(
  req: Request,
): void {
  if (
    Object.keys(
      req.query,
    ).length > 0
  ) {
    throw new VerificationPackageError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function emptyBody(
  req: Request,
): void {
  if (
    typeof req.body !==
      'object' ||
    req.body === null ||
    Array.isArray(
      req.body,
    ) ||
    Object.keys(
      req.body,
    ).length > 0
  ) {
    throw new VerificationPackageError(
      400,
      'Send an empty JSON object.',
    );
  }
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

function contentDispositionFileName(
  name: string,
): string {
  return encodeURIComponent(
    name,
  ).replace(
    /[!'()*]/g,
    (character) =>
      `%${character
        .charCodeAt(0)
        .toString(16)
        .toUpperCase()}`,
  );
}

function sendPdf(
  res: Response,
  fileName: string,
  bytes: Buffer,
): void {
  res.set(
    'Content-Type',
    'application/pdf',
  );

  res.set(
    'Content-Disposition',
    `attachment; filename="verification-document.pdf"; filename*=UTF-8''${contentDispositionFileName(
      fileName,
    )}`,
  );

  res.set(
    'X-Content-Type-Options',
    'nosniff',
  );

  res.send(bytes);
}

verificationPackagesRouter.use(
  requireAuth,
);

verificationPackagesRouter.use(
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

verificationPackagesRouter.post(
  '/submissions/:id/package',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);
      emptyBody(req);

      const artifact =
        await compileOwnerSubmissionPackage(
          token(req),
          id(req),
        );

      res
        .status(201)
        .json({
          package:
            artifact,
        });
    },
  ),
);

verificationPackagesRouter.get(
  '/submissions/:id/package/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadOwnerSubmissionPackage(
          token(req),
          id(req),
        );

      sendPdf(
        res,
        result.artifact
          .file_name,
        result.bytes,
      );
    },
  ),
);

verificationPackagesRouter.get(
  '/submissions/:id/decision-letter/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadOwnerDecisionLetter(
          token(req),
          id(req),
        );

      sendPdf(
        res,
        result.artifact
          .file_name,
        result.bytes,
      );
    },
  ),
);

verificationPackagesRouter.use(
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
        VerificationPackageError ||
      error instanceof
        VerificationDecisionLetterError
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
        'The verification document is temporarily unavailable.',
    });
  },
);