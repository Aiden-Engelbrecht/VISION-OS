import express, {
  Router,
} from 'express';

import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';

import {
  requireAuth,
} from '../middleware/requireAuth.js';

import {
  deleteCorrectiveEvidence,
  downloadCorrectiveEvidence,
  listCorrectiveEvidence,
  uploadCorrectiveEvidence,
  VerificationCorrectiveEvidenceError,
} from '../services/verificationCorrectiveEvidence.service.js';

export const verificationCorrectiveEvidenceRouter =
  Router();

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
    throw new VerificationCorrectiveEvidenceError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function pathId(
  req: Request,
  name:
    | 'actionId'
    | 'evidenceId',
): number {
  const value =
    req.params[name];

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(
      value,
    ) ||
    Number(value) >
      2147483647
  ) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'Invalid record ID.',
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
    throw new VerificationCorrectiveEvidenceError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function decodedHeader(
  req: Request,
  name: string,
  label: string,
): string {
  const value =
    req.get(name);

  if (!value) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      `${label} is required.`,
    );
  }

  try {
    return decodeURIComponent(
      value,
    );
  } catch {
    throw new VerificationCorrectiveEvidenceError(
      400,
      `${label} is invalid.`,
    );
  }
}

function fileType(
  req: Request,
): string {
  const value =
    req.get(
      'x-file-type',
    );

  if (!value) {
    throw new VerificationCorrectiveEvidenceError(
      400,
      'File type is required.',
    );
  }

  return value;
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

verificationCorrectiveEvidenceRouter.use(
  requireAuth,
);

verificationCorrectiveEvidenceRouter.use(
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

verificationCorrectiveEvidenceRouter.get(
  '/corrective-actions/:actionId/evidence',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      res.json(
        await listCorrectiveEvidence(
          token(req),
          pathId(
            req,
            'actionId',
          ),
        ),
      );
    },
  ),
);

verificationCorrectiveEvidenceRouter.post(
  '/corrective-actions/:actionId/evidence',
  express.raw({
    type:
      'application/octet-stream',
    limit: '10mb',
  }),
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      if (
        !Buffer.isBuffer(
          req.body,
        )
      ) {
        throw new VerificationCorrectiveEvidenceError(
          400,
          'Send file bytes using Content-Type: application/octet-stream.',
        );
      }

      const result =
        await uploadCorrectiveEvidence(
          token(req),
          pathId(
            req,
            'actionId',
          ),
          {
            fileName:
              decodedHeader(
                req,
                'x-file-name',
                'File name',
              ),
            fileType:
              fileType(req),
            correctionNote:
              decodedHeader(
                req,
                'x-correction-note',
                'Correction explanation',
              ),
            bytes:
              req.body,
          },
        );

      res
        .status(201)
        .json(result);
    },
  ),
);

verificationCorrectiveEvidenceRouter.get(
  '/corrective-actions/:actionId/evidence/:evidenceId/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      const result =
        await downloadCorrectiveEvidence(
          token(req),
          pathId(
            req,
            'actionId',
          ),
          pathId(
            req,
            'evidenceId',
          ),
        );

      res.set(
        'Content-Type',
        result.evidence
          .file_type,
      );

      res.set(
        'Content-Disposition',
        `attachment; filename="corrective-evidence"; filename*=UTF-8''${contentDispositionFileName(
          result.evidence
            .file_name,
        )}`,
      );

      res.set(
        'X-Content-Type-Options',
        'nosniff',
      );

      res.send(
        result.bytes,
      );
    },
  ),
);

verificationCorrectiveEvidenceRouter.delete(
  '/corrective-actions/:actionId/evidence/:evidenceId',
  endpoint(
    async (
      req,
      res,
    ) => {
      noQuery(req);

      await deleteCorrectiveEvidence(
        token(req),
        pathId(
          req,
          'actionId',
        ),
        pathId(
          req,
          'evidenceId',
        ),
      );

      res.json({
        deleted: true,
      });
    },
  ),
);

verificationCorrectiveEvidenceRouter.use(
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
      VerificationCorrectiveEvidenceError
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

    if (
      typeof error ===
        'object' &&
      error !== null &&
      'type' in error &&
      error.type ===
        'entity.too.large'
    ) {
      res.status(413).json({
        error:
          'Maximum file size is 10 MiB.',
      });

      return;
    }

    res.status(503).json({
      error:
        'Corrective evidence is temporarily unavailable.',
    });
  },
);