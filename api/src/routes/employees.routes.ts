import express, { Router } from 'express';
import type {
  NextFunction,
  Request,
  RequestHandler,
  Response,
} from 'express';
import { createClient } from '@supabase/supabase-js';

import { env } from '../config/env.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';
import { requireAuth } from '../middleware/requireAuth.js';

export const employeesRouter = Router();

const BUCKET = 'vision-employee-documents';
const MAX_SIZE = 10 * 1024 * 1024;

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

class EmployeeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'EmployeeError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function accessToken(req: Request): string {
  const match = /^Bearer\s+(\S+)$/i.exec(
    req.get('authorization') ?? '',
  );

  if (!match?.[1]) {
    throw new EmployeeError(401, 'Please sign in again.');
  }

  return match[1];
}

function id(req: Request, key: string): number {
  const value = req.params[key];

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new EmployeeError(400, 'Invalid record ID.');
  }

  return Number(value);
}

function noQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new EmployeeError(400, 'This endpoint does not accept query parameters.');
  }
}

function jsonBody(req: Request): Record<string, unknown> {
  if (!isObject(req.body)) {
    throw new EmployeeError(400, 'Send a JSON object.');
  }

  return req.body;
}

function statusFor(code?: string): number {
  if (code === 'PT400') return 400;
  if (code === 'PT401') return 401;
  if (code === 'PT403' || code === '42501') return 403;
  if (code === 'PT404') return 404;
  if (code === 'PT409' || code === '23505') return 409;
  if (code === '22007' || code === '22P02' || code === '23514') return 400;
  return 502;
}

async function rpc(
  req: Request,
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await supabaseForUser(accessToken(req)).rpc(
    'employee_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    const status = statusFor(error.code);
    throw new EmployeeError(
      status,
      error.code?.startsWith('PT')
        ? error.message
        : status === 409
          ? 'This record changed or conflicts with existing data. Reload and try again.'
          : 'Employees are temporarily unavailable.',
    );
  }

  return data;
}

function endpoint(
  handler: (req: Request, res: Response) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

function documentFrom(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.document)) {
    throw new EmployeeError(502, 'Unexpected document response.');
  }

  const document = value.document;

  if (
    typeof document.employee_document_id !== 'number' ||
    typeof document.employee_id !== 'number' ||
    typeof document.file_name !== 'string' ||
    typeof document.file_type !== 'string' ||
    typeof document.byte_size !== 'number' ||
    typeof document.storage_path !== 'string'
  ) {
    throw new EmployeeError(502, 'Unexpected document metadata.');
  }

  return document;
}

function validContent(type: string, bytes: Buffer): boolean {
  if (type === 'application/pdf') {
    return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  }

  if (type === 'image/png') {
    return bytes.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    );
  }

  if (type === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (
    type ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return bytes[0] === 0x50 && bytes[1] === 0x4b;
  }

  return false;
}

function safeName(name: string): string {
  return encodeURIComponent(name).replace(
    /[!'()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

employeesRouter.use(requireAuth);
employeesRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

employeesRouter.get(
  '/',
  endpoint(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    res.json(await rpc(req, 'employee.list', { q }));
  }),
);

employeesRouter.get(
  '/managers',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'managers.list', {}));
  }),
);

employeesRouter.post(
  '/',
  endpoint(async (req, res) => {
    noQuery(req);
    res.status(201).json(
      await rpc(req, 'employee.create', jsonBody(req)),
    );
  }),
);

employeesRouter.patch(
  '/:employeeId',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(
      await rpc(req, 'employee.update', {
        ...jsonBody(req),
        employee_id: id(req, 'employeeId'),
      }),
    );
  }),
);

employeesRouter.get(
  '/:employeeId/documents',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'document.list', {
      employee_id: id(req, 'employeeId'),
    }));
  }),
);

employeesRouter.post(
  '/:employeeId/documents',
  express.raw({
    type: 'application/octet-stream',
    limit: '10mb',
  }),
  endpoint(async (req, res) => {
    noQuery(req);

    if (!Buffer.isBuffer(req.body) || req.body.length < 1) {
      throw new EmployeeError(400, 'Choose a non-empty file.');
    }

    if (req.body.length > MAX_SIZE) {
      throw new EmployeeError(413, 'Files must be 10 MiB or smaller.');
    }

    const fileName = req.get('x-file-name') ?? '';
    const fileType = req.get('x-file-type') ?? '';

    const prepared = await rpc(req, 'document.prepare', {
      employee_id: id(req, 'employeeId'),
      file_name: fileName,
      file_type: fileType,
      byte_size: req.body.length,
    });

    const document = documentFrom(prepared);

    if (!validContent(fileType, req.body)) {
      await rpc(req, 'document.cancel', {
        employee_id: id(req, 'employeeId'),
        employee_document_id: document.employee_document_id,
      });

      throw new EmployeeError(400, 'File content does not match its type.');
    }

    const { error: uploadError } = await storage
      .storage
      .from(BUCKET)
      .upload(document.storage_path as string, req.body, {
        cacheControl: '0',
        contentType: fileType,
        upsert: false,
      });

    if (uploadError) {
      await rpc(req, 'document.cancel', {
        employee_id: id(req, 'employeeId'),
        employee_document_id: document.employee_document_id,
      });

      throw new EmployeeError(502, 'The contract could not be uploaded.');
    }

    try {
      const completed = await rpc(req, 'document.complete', {
        employee_id: id(req, 'employeeId'),
        employee_document_id: document.employee_document_id,
      });

      res.status(201).json(completed);
    } catch (error) {
      await storage.storage.from(BUCKET).remove([
        document.storage_path as string,
      ]);
      throw error;
    }
  }),
);

employeesRouter.get(
  '/:employeeId/documents/:documentId/download',
  endpoint(async (req, res) => {
    noQuery(req);

    const result = await rpc(req, 'document.download_info', {
      employee_id: id(req, 'employeeId'),
      employee_document_id: id(req, 'documentId'),
    });

    const document = documentFrom(result);

    const { data, error } = await storage
      .storage
      .from(BUCKET)
      .download(document.storage_path as string);

    if (error || !data) {
      throw new EmployeeError(502, 'The contract could not be downloaded.');
    }

    res.set('Content-Type', document.file_type as string);
    res.set(
      'Content-Disposition',
      `attachment; filename="document"; filename*=UTF-8''${safeName(
        document.file_name as string,
      )}`,
    );
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(await data.arrayBuffer()));
  }),
);

employeesRouter.use(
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

    if (error instanceof EmployeeError) {
      res.status(error.status).json({ error: error.message });
      return;
    }

    if (isObject(error) && error.type === 'entity.too.large') {
      res.status(413).json({ error: 'Files must be 10 MiB or smaller.' });
      return;
    }

    res.status(503).json({ error: 'Employees are temporarily unavailable.' });
  },
);