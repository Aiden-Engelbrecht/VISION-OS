import { Router } from 'express';
import type {
  Request,
  Response,
  NextFunction,
  RequestHandler,
} from 'express';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const complianceIntelligenceRouter = Router();

class RouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RouteError';
  }
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

function noQuery(req: Request) {
  if (Object.keys(req.query).length > 0) {
    throw new RouteError(
      400,
      'This request does not accept query parameters.',
    );
  }
}

function emptyBody(req: Request) {
  if (!isObject(req.body) || Object.keys(req.body).length > 0) {
    throw new RouteError(400, 'Send an empty JSON object.');
  }
}

function positiveId(value: unknown): number {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,9}$/.test(value)
  ) {
    throw new RouteError(400, 'Invalid framework version ID.');
  }

  const id = Number(value);

  if (!Number.isSafeInteger(id) || id > 2147483647) {
    throw new RouteError(400, 'Invalid framework version ID.');
  }

  return id;
}

function accessToken(req: Request): string {
  const match = /^Bearer\s+(\S+)$/i.exec(
    req.get('authorization') ?? '',
  );

  if (!match) {
    throw new RouteError(401, 'Please sign in again.');
  }

  return match[1]!;
}

async function rpc(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const client = supabaseForUser(accessToken(req));

  const { data, error } = await client.rpc(
    'compliance_intelligence',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    const statusByCode: Record<string, number> = {
      PT400: 400,
      PT401: 401,
      PT403: 403,
      PT404: 404,
      PT409: 409,
      '42501': 403,
      '23505': 409,
    };

    const status = statusByCode[error.code];

    if (status) {
      throw new RouteError(status, error.message);
    }

    console.error(
      'Compliance intelligence database error:',
      error.code,
    );

    throw new RouteError(
      502,
      'The compliance intelligence request failed.',
    );
  }

  if (!isObject(data)) {
    throw new RouteError(
      502,
      'The database returned an unexpected response.',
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
  return (req, res, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

complianceIntelligenceRouter.use(requireAuth);

complianceIntelligenceRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ── GET /catalogue ──────────────────────────────────────────────
// Returns only verified, current framework versions available for
// adoption. Draft versions are deliberately hidden here.
complianceIntelligenceRouter.get(
  '/catalogue',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'catalogue', {}));
  }),
);

// ── GET /catalogue/drafts ───────────────────────────────────────
// Development-only. Returns draft templates alongside verified
// versions so the UI can be built before source review finishes.
// Requires compliance.frameworks.read.
complianceIntelligenceRouter.get(
  '/catalogue/drafts',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'catalogue.drafts', {}));
  }),
);

// ── GET /templates/:versionId/preview ───────────────────────────
// Preview of a version's requirements. Works regardless of review
// status. Requires compliance.frameworks.read.
complianceIntelligenceRouter.get(
  '/templates/:versionId/preview',
  endpoint(async (req, res) => {
    noQuery(req);

    const versionId = positiveId(req.params.versionId);

    res.json(
      await rpc(req, 'template.preview', {
        version_id: versionId,
      }),
    );
  }),
);

// ── POST /templates/:versionId/adopt ────────────────────────────
// Adopts a verified framework version into the caller's business.
// Requires compliance.frameworks.manage.
complianceIntelligenceRouter.post(
  '/templates/:versionId/adopt',
  endpoint(async (req, res) => {
    noQuery(req);
    emptyBody(req);

    const versionId = positiveId(req.params.versionId);

    const result = await rpc(req, 'template.adopt', {
      version_id: versionId,
    });

    res.status(201).json(result);
  }),
);

// ── POST /templates/:versionId/verify ───────────────────────────
// Internal operation for marking a draft version as verified.
// Requires compliance.frameworks.manage. Should be restricted to
// administrators in production; used during development after a
// reviewer has checked the source material.
complianceIntelligenceRouter.post(
  '/templates/:versionId/verify',
  endpoint(async (req, res) => {
    noQuery(req);
    emptyBody(req);

    const versionId = positiveId(req.params.versionId);

    const result = await rpc(req, 'template.verify', {
      version_id: versionId,
      content_rights_reviewed: true,
    });

    res.json(result);
  }),
);

// ── GET /frameworks/:frameworkId/compliance ─────────────────────
// Returns the business-owned requirements for an adopted framework
// with their latest assessment state, ordered by priority and
// compliance status as a Kaizen roadmap.
complianceIntelligenceRouter.get(
  '/frameworks/:frameworkId/compliance',
  endpoint(async (req, res) => {
    noQuery(req);

    const frameworkId = positiveId(req.params.frameworkId);

    res.json(
      await rpc(req, 'framework.compliance', {
        framework_id: frameworkId,
      }),
    );
  }),
);

complianceIntelligenceRouter.use(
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

    if (error instanceof RouteError) {
      res.status(error.status).json({
        error: error.message,
      });
      return;
    }

    res.status(503).json({
      error:
        'The compliance intelligence service is temporarily unavailable.',
    });
  },
);