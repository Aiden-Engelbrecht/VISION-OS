import express, { Router } from 'express';

import type {
  Request,
  Response,
  NextFunction,
  RequestHandler,
} from 'express';

import { supabaseForUser } from '../lib/supabaseForUser.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const complianceCompletionRouter = Router();

const BUCKET = 'vision-compliance-evidence';

class RequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function client(req: Request) {
  const authorization = req.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    throw new RequestError(401, 'Please sign in again.');
  }

  return supabaseForUser(match[1]!);
}

function statusFor(code: string): number {
  if (/^PT(400|401|403|404|409)$/.test(code)) {
    return Number(code.slice(2));
  }

  if (code === '42501') return 403;
  if (code === '23505') return 409;

  if (
    ['23502', '23514', '22007', '22008', '22P02'].includes(
      code,
    )
  ) {
    return 400;
  }

  return 500;
}

async function rpc(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
) {
  const { data, error } = await client(req).rpc(
    'compliance_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    const status = statusFor(error.code);

    const message =
      status === 500
        ? 'The database could not complete this request. Check the API and migration setup.'
        : error.code.startsWith('PT')
          ? error.message
          : 'The request conflicts with a data or access rule.';

    throw new RequestError(status, message);
  }

  return data as unknown;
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

function input(
  req: Request,
  fromQuery = false,
): Record<string, unknown> {
  if (fromQuery) {
    const out: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(req.query)) {
      if (typeof value !== 'string') {
        throw new RequestError(
          400,
          'Query parameters must be single values.',
        );
      }

      out[key] = value;
    }

    return out;
  }

  if (Object.keys(req.query).length) {
    throw new RequestError(
      400,
      'This operation does not accept query parameters.',
    );
  }

  if (!object(req.body)) {
    throw new RequestError(400, 'Send a JSON object.');
  }

  return req.body;
}

function pathId(req: Request): number {
  const value = req.params.id;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new RequestError(400, 'Invalid record ID.');
  }

  return Number(value);
}

function endpoint(
  fn: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void fn(req, res).catch(next);
  };
}

complianceCompletionRouter.use(requireAuth);

complianceCompletionRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const reads: [string, string][] = [
  ['/frameworks', 'framework.search'],
  ['/requirements', 'requirement.search'],
  ['/actions', 'action.search'],
  ['/overview', 'overview'],
  ['/documents', 'document.list'],
  ['/reminder-rule', 'reminder.get'],
  ['/notifications', 'notification.list'],
  ['/audit', 'audit.search'],
];

for (const [path, operation] of reads) {
  complianceCompletionRouter.get(
    path,
    endpoint(async (req, res) => {
      res.json(
        await rpc(req, operation, input(req, true)),
      );
    }),
  );
}

const edits: [string, string][] = [
  ['/frameworks/:id', 'framework.update'],
  ['/requirements/:id', 'requirement.update'],
  ['/actions/:id', 'action.update'],
  ['/notifications/:id', 'notification.read'],
];

for (const [path, operation] of edits) {
  complianceCompletionRouter.patch(
    path,
    endpoint(async (req, res) => {
      const body = input(req);

      if ('id' in body) {
        throw new RequestError(
          400,
          'Provide the ID in the URL only.',
        );
      }

      res.json(
        await rpc(req, operation, {
          ...body,
          id: pathId(req),
        }),
      );
    }),
  );
}

complianceCompletionRouter.put(
  '/reminder-rule',
  endpoint(async (req, res) => {
    res.json(
      await rpc(req, 'reminder.save', input(req)),
    );
  }),
);

complianceCompletionRouter.post(
  '/documents/prepare',
  endpoint(async (req, res) => {
    res.json(
      await rpc(req, 'document.prepare', input(req)),
    );
  }),
);

function documentFrom(data: unknown) {
  if (!object(data) || !object(data.document)) {
    throw new RequestError(
      500,
      'Unexpected document response.',
    );
  }

  const d = data.document;

  if (
    typeof d.storage_path !== 'string' ||
    typeof d.file_type !== 'string' ||
    typeof d.file_name !== 'string' ||
    typeof d.expected_bytes !== 'number'
  ) {
    throw new RequestError(
      500,
      'Unexpected document metadata.',
    );
  }

  return {
    storagePath: d.storage_path,
    fileType: d.file_type,
    fileName: d.file_name,
    bytes: d.expected_bytes,
  };
}

function noQuery(req: Request) {
  if (Object.keys(req.query).length) {
    throw new RequestError(
      400,
      'Unexpected query parameters.',
    );
  }
}

complianceCompletionRouter.put(
  '/documents/:id/content',

  express.raw({
    type: 'application/octet-stream',
    limit: '10mb',
  }),

  endpoint(async (req, res) => {
    noQuery(req);

    if (!Buffer.isBuffer(req.body)) {
      throw new RequestError(
        400,
        'Send file bytes with Content-Type: application/octet-stream.',
      );
    }

    const d = documentFrom(
      await rpc(req, 'document.upload_info', {
        id: pathId(req),
      }),
    );

    const bytes: Buffer = req.body;

    if (bytes.length !== d.bytes) {
      throw new RequestError(
        400,
        'File size does not match the reservation.',
      );
    }

    const valid =
      d.fileType === 'application/pdf'
        ? bytes.subarray(0, 5).toString('ascii') === '%PDF-'
        : d.fileType === 'image/png'
          ? bytes.subarray(0, 8).equals(
              Buffer.from([
                137, 80, 78, 71, 13, 10, 26, 10,
              ]),
            )
          : d.fileType === 'image/jpeg'
            ? bytes[0] === 255 &&
              bytes[1] === 216 &&
              bytes[2] === 255
            : false;

    if (!valid) {
      throw new RequestError(
        400,
        'File signature does not match PDF, PNG or JPEG.',
      );
    }

    const { error } = await client(req)
      .storage
      .from(BUCKET)
      .upload(d.storagePath, bytes, {
        contentType: d.fileType,
        upsert: false,
        cacheControl: '0',
      });

    if (error) {
      throw new RequestError(
        409,
        'Upload did not finish or the object already exists. Try completing the reservation; if that fails, cancel and reserve again.',
      );
    }

    res.status(201).json({
      uploaded: true,
      next: 'Call the complete endpoint for this document ID.',
    });
  }),
);

complianceCompletionRouter.post(
  '/documents/:id/complete',
  endpoint(async (req, res) => {
    const body = input(req);

    if (Object.keys(body).length) {
      throw new RequestError(
        400,
        'Send an empty JSON object.',
      );
    }

    res.json(
      await rpc(req, 'document.complete', {
        id: pathId(req),
      }),
    );
  }),
);

complianceCompletionRouter.post(
  '/documents/:id/cancel',
  endpoint(async (req, res) => {
    const body = input(req);

    if (Object.keys(body).length) {
      throw new RequestError(
        400,
        'Send an empty JSON object.',
      );
    }

    const result = await rpc(
      req,
      'document.cancel',
      { id: pathId(req) },
    );

    const d = documentFrom(result);

    const { error } = await client(req)
      .storage
      .from(BUCKET)
      .remove([d.storagePath]);

    res.json({
      ...(object(result) ? result : {}),
      cleanup_pending: Boolean(error),
    });
  }),
);

complianceCompletionRouter.get(
  '/documents/:id/download',
  endpoint(async (req, res) => {
    noQuery(req);

    const d = documentFrom(
      await rpc(req, 'document.download_info', {
        id: pathId(req),
      }),
    );

    const { data, error } = await client(req)
      .storage
      .from(BUCKET)
      .download(d.storagePath);

    if (error || !data) {
      throw new RequestError(
        502,
        'Evidence file could not be downloaded. Try again.',
      );
    }

    const filename = encodeURIComponent(
      d.fileName,
    ).replace(
      /[!'()*]/g,
      (ch) =>
        `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
    );

    res.set(
      'Content-Type',
      'application/octet-stream',
    );

    res.set(
      'Content-Disposition',
      `attachment; filename="evidence"; filename*=UTF-8''${filename}`,
    );

    res.set('X-Content-Type-Options', 'nosniff');

    res.send(
      Buffer.from(await data.arrayBuffer()),
    );
  }),
);

complianceCompletionRouter.use(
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

    if (error instanceof RequestError) {
      res.status(error.status).json({
        error: error.message,
      });
      return;
    }

    if (
      object(error) &&
      error.type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'Maximum file size is 10 MiB.',
      });
      return;
    }

    res.status(503).json({
      error:
        'The backend could not reach a dependency. Retry reads; check saved data before retrying writes.',
    });
  },
);