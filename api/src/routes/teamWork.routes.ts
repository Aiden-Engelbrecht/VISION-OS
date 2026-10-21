import { randomUUID } from 'node:crypto';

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
  createClient,
} from '@supabase/supabase-js';

import { env } from '../config/env.js';

import {
  supabaseForUser,
} from '../lib/supabaseForUser.js';

import {
  requireAuth,
} from '../middleware/requireAuth.js';

export const teamWorkRouter = Router();

const BUCKET =
  'vision-team-work-evidence';

const MAX_SIZE =
  10 * 1024 * 1024;

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const allowedOperations = new Set([
  'overview',
  'people.list',
  'relationship.list',
  'task.list',
  'task.get',
  'task.assign',
  'task.assign_to_manager',
  'submission.list',
  'submission.get',
  'submission.open',
  'submission.save',
  'submission.submit',
  'review.queue',
  'review.decide',
  'event.list',
]);

const storage = createClient(
  env.supabaseUrl,
  env.supabaseServiceRoleKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  },
);

class TeamWorkError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'TeamWorkError';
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

function getAccessToken(
  req: Request,
): string {
  const match = /^Bearer\s+(\S+)$/i.exec(
    req.get('authorization') ?? '',
  );

  if (!match?.[1]) {
    throw new TeamWorkError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function recordId(
  value: unknown,
): number {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new TeamWorkError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function databaseStatus(
  code?: string,
): number {
  if (code?.startsWith('PT')) {
    const parsed = Number(
      code.slice(2),
    );

    if (
      [400, 401, 403, 404, 409]
        .includes(parsed)
    ) {
      return parsed;
    }
  }

  if (code === '42501') {
    return 403;
  }

  if (code === '23505') {
    return 409;
  }

  if (
    [
      '23502',
      '23503',
      '23514',
      '22P02',
    ].includes(code ?? '')
  ) {
    return 400;
  }

  return 503;
}

async function callWorkspace(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const client = supabaseForUser(
    getAccessToken(req),
  );

  const rpcResult =
    operation ===
    'task.assign_to_manager'
      ? await client.rpc(
          'team_work_assign_manager' as never,
          {
            p_input: input,
          } as never,
        )
      : operation === 'review.decide'
        ? await client.rpc(
            'team_work_decide_review' as never,
            {
              p_input: input,
            } as never,
          )
        : await client.rpc(
            'team_work_workspace',
            {
              p_operation: operation,
              p_input: input,
            },
          );

  const {
    data,
    error,
  } = rpcResult as unknown as {
    data: unknown;
    error: {
      code?: string;
      message: string;
    } | null;
  };

  if (error) {
    const status = databaseStatus(
      error.code,
    );

    throw new TeamWorkError(
      status,
      error.code?.startsWith('PT')
        ? error.message
        : status === 409
          ? 'This record changed. Reload and try again.'
          : status === 400
            ? 'Check the information and try again.'
            : status === 403
              ? 'You do not have permission for this action.'
              : 'Team Work is temporarily unavailable.',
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

function jsonBody(
  req: Request,
): Record<string, unknown> {
  if (
    Object.keys(req.query).length > 0
  ) {
    throw new TeamWorkError(
      400,
      'This operation does not accept query parameters.',
    );
  }

  if (!isObject(req.body)) {
    throw new TeamWorkError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function fileNameFromHeader(
  req: Request,
): string {
  const encoded =
    req.get('x-file-name') ?? '';

  let name: string;

  try {
    name =
      decodeURIComponent(encoded);
  } catch {
    throw new TeamWorkError(
      400,
      'The file name is invalid.',
    );
  }

  const cleaned = name
    .replace(/[\\/]/g, '_')
    .replace(
      /[\u0000-\u001f\u007f]/g,
      '',
    )
    .trim();

  if (
    !cleaned ||
    cleaned.length > 200
  ) {
    throw new TeamWorkError(
      400,
      'The file name is invalid.',
    );
  }

  return cleaned;
}

function fileTypeFromHeader(
  req: Request,
  fileName: string,
): string {
  const reportedType = (
    req.get('x-file-type') ?? ''
  )
    .trim()
    .toLowerCase();

  if (
    fileName
      .toLowerCase()
      .endsWith('.docx')
  ) {
    const permittedDocxTypes =
      new Set([
        '',
        DOCX_TYPE,
        'application/zip',
        'application/octet-stream',
      ]);

    if (
      permittedDocxTypes.has(
        reportedType,
      )
    ) {
      return DOCX_TYPE;
    }
  }

  return reportedType;
}

function validContent(
  type: string,
  bytes: Buffer,
): boolean {
  if (type === 'application/pdf') {
    return (
      bytes
        .subarray(0, 5)
        .toString('ascii') ===
      '%PDF-'
    );
  }

  if (type === 'image/png') {
    return bytes
      .subarray(0, 8)
      .equals(
        Buffer.from([
          137,
          80,
          78,
          71,
          13,
          10,
          26,
          10,
        ]),
      );
  }

  if (type === 'image/jpeg') {
    return (
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (type === DOCX_TYPE) {
    /*
     * DOCX is an Open XML ZIP container.
     * ZIP containers begin with the PK signature.
     */
    return (
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b
    );
  }

  return false;
}

function safeName(
  name: string,
): string {
  return encodeURIComponent(name)
    .replace(
      /[!'()*]/g,
      (character) =>
        `%${character
          .charCodeAt(0)
          .toString(16)
          .toUpperCase()}`,
    );
}

teamWorkRouter.use(requireAuth);

teamWorkRouter.use(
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

teamWorkRouter.post(
  '/operation',
  endpoint(
    async (
      req,
      res,
    ) => {
      const body =
        jsonBody(req);

      const operation =
        body.operation;

      const input =
        body.input;

      if (
        typeof operation !==
          'string' ||
        !allowedOperations.has(
          operation,
        )
      ) {
        throw new TeamWorkError(
          400,
          'Unknown Team Work operation.',
        );
      }

      if (!isObject(input)) {
        throw new TeamWorkError(
          400,
          'Send an operation input object.',
        );
      }

      res.json(
        await callWorkspace(
          req,
          operation,
          input,
        ),
      );
    },
  ),
);

teamWorkRouter.post(
  '/submissions/:submissionId/evidence',
  express.raw({
    type: 'application/octet-stream',
    limit: '10mb',
  }),
  endpoint(
    async (
      req,
      res,
    ) => {
      if (
        Object.keys(req.query)
          .length > 0
      ) {
        throw new TeamWorkError(
          400,
          'This operation does not accept query parameters.',
        );
      }

      if (
        !Buffer.isBuffer(req.body) ||
        req.body.length === 0
      ) {
        throw new TeamWorkError(
          400,
          'Choose a non-empty file.',
        );
      }

      if (
        req.body.length >
        MAX_SIZE
      ) {
        throw new TeamWorkError(
          413,
          'Files must be 10 MiB or smaller.',
        );
      }

      const submissionId =
        recordId(
          req.params.submissionId,
        );

      const fileName =
        fileNameFromHeader(req);

      const fileType =
        fileTypeFromHeader(
          req,
          fileName,
        );

      const employeeNote =
        req
          .get('x-employee-note')
          ?.trim() ?? '';

      if (
        !validContent(
          fileType,
          req.body,
        )
      ) {
        throw new TeamWorkError(
          400,
          'Choose a valid PDF, DOCX, PNG, or JPEG file.',
        );
      }

      if (
        employeeNote.length >
        3000
      ) {
        throw new TeamWorkError(
          400,
          'The evidence note is too long.',
        );
      }

      const detail =
        await callWorkspace(
          req,
          'submission.get',
          {
            task_completion_submission_id:
              submissionId,
          },
        );

      if (
        !isObject(detail) ||
        !isObject(
          detail.submission,
        )
      ) {
        throw new TeamWorkError(
          502,
          'The submission response was unexpected.',
        );
      }

      const submission =
        detail.submission;

      const businessId =
        submission.business_id;

      const taskId =
        submission.task_id;

      if (
        typeof businessId !==
          'number' ||
        typeof taskId !==
          'number'
      ) {
        throw new TeamWorkError(
          502,
          'The submission details were incomplete.',
        );
      }

      const storagePath = [
        `business-${businessId}`,
        `task-${taskId}`,
        `submission-${submissionId}`,
        `${randomUUID()}-${safeName(
          fileName,
        )}`,
      ].join('/');

      const {
        error: uploadError,
      } = await storage
        .storage
        .from(BUCKET)
        .upload(
          storagePath,
          req.body,
          {
            cacheControl: '0',
            contentType: fileType,
            upsert: false,
          },
        );

      if (uploadError) {
        throw new TeamWorkError(
          502,
          'The evidence upload failed.',
        );
      }

      try {
        const result =
          await callWorkspace(
            req,
            'evidence.record',
            {
              task_completion_submission_id:
                submissionId,
              request_id:
                randomUUID(),
              file_name:
                fileName,
              file_type:
                fileType,
              storage_path:
                storagePath,
              byte_size:
                req.body.length,
              employee_note:
                employeeNote ||
                null,
            },
          );

        res
          .status(201)
          .json(result);
      } catch (error) {
        await storage
          .storage
          .from(BUCKET)
          .remove([
            storagePath,
          ]);

        throw error;
      }
    },
  ),
);

teamWorkRouter.get(
  '/evidence/:evidenceId/download',
  endpoint(
    async (
      req,
      res,
    ) => {
      if (
        Object.keys(req.query)
          .length > 0
      ) {
        throw new TeamWorkError(
          400,
          'This operation does not accept query parameters.',
        );
      }

      const result =
        await callWorkspace(
          req,
          'evidence.download',
          {
            task_completion_evidence_id:
              recordId(
                req.params
                  .evidenceId,
              ),
          },
        );

      if (
        !isObject(result) ||
        !isObject(
          result.evidence,
        )
      ) {
        throw new TeamWorkError(
          502,
          'The evidence response was unexpected.',
        );
      }

      const evidence =
        result.evidence;

      if (
        typeof evidence
          .storage_path !==
          'string' ||
        typeof evidence
          .file_name !==
          'string' ||
        typeof evidence
          .file_type !==
          'string'
      ) {
        throw new TeamWorkError(
          502,
          'The evidence details were incomplete.',
        );
      }

      const {
        data,
        error,
      } = await storage
        .storage
        .from(BUCKET)
        .download(
          evidence.storage_path,
        );

      if (
        error ||
        !data
      ) {
        throw new TeamWorkError(
          502,
          'The evidence download failed.',
        );
      }

      res.set(
        'Content-Type',
        evidence.file_type,
      );

      res.set(
        'Content-Disposition',
        `attachment; filename="evidence"; filename*=UTF-8''${safeName(
          evidence.file_name,
        )}`,
      );

      res.set(
        'X-Content-Type-Options',
        'nosniff',
      );

      res.send(
        Buffer.from(
          await data.arrayBuffer(),
        ),
      );
    },
  ),
);

teamWorkRouter.use(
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
      TeamWorkError
    ) {
      res
        .status(error.status)
        .json({
          error: error.message,
        });

      return;
    }

    if (
      isObject(error) &&
      error.type ===
        'entity.too.large'
    ) {
      res
        .status(413)
        .json({
          error:
            'Files must be 10 MiB or smaller.',
        });

      return;
    }

    res
      .status(503)
      .json({
        error:
          'Team Work is temporarily unavailable.',
      });
  },
);