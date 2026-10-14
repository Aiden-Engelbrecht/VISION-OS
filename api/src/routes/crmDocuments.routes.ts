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

export const crmDocumentsRouter = Router();

const BUCKET = 'vision-client-documents';

const PDF_TYPE = 'application/pdf';

const DOCX_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const storageClient = createClient(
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

class CrmDocumentError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'CrmDocumentError';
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
    throw new CrmDocumentError(
      401,
      'Please sign in again.',
    );
  }

  return match[1];
}

function client(req: Request) {
  return supabaseForUser(token(req));
}

function id(
  req: Request,
  name: 'customerId' | 'documentId',
): number {
  const value = req.params[name];

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new CrmDocumentError(
      400,
      'Invalid record ID.',
    );
  }

  return Number(value);
}

function body(req: Request): Record<string, unknown> {
  if (!object(req.body)) {
    throw new CrmDocumentError(
      400,
      'Send a JSON object.',
    );
  }

  return req.body;
}

function noQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new CrmDocumentError(
      400,
      'This endpoint does not accept query parameters.',
    );
  }
}

function statusFor(code: string | undefined): number {
  if (code === 'PT400') return 400;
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
    'crm_document_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    throw new CrmDocumentError(
      statusFor(error.code),
      error.code?.startsWith('PT')
        ? error.message
        : 'Client documents are temporarily unavailable.',
    );
  }

  return data;
}

async function deleteRpc(
  req: Request,
  operation: 'info' | 'delete',
  customerId: number,
  documentId: number,
): Promise<unknown> {
  const { data, error } = await client(req).rpc(
    'crm_client_document_delete',
    {
      p_operation: operation,
      p_customer_id: customerId,
      p_document_id: documentId,
    },
  );

  if (error) {
    throw new CrmDocumentError(
      statusFor(error.code),
      error.code?.startsWith('PT')
        ? error.message
        : 'Client documents are temporarily unavailable.',
    );
  }

  return data;
}

function documentFrom(data: unknown) {
  if (!object(data) || !object(data.document)) {
    throw new CrmDocumentError(
      502,
      'Unexpected document response.',
    );
  }

  const document = data.document;

  if (
    typeof document.client_document_id !== 'number' ||
    typeof document.customer_id !== 'number' ||
    typeof document.file_name !== 'string' ||
    typeof document.file_type !== 'string' ||
    typeof document.byte_size !== 'number' ||
    typeof document.storage_path !== 'string'
  ) {
    throw new CrmDocumentError(
      502,
      'Unexpected document metadata.',
    );
  }

  return {
    id: document.client_document_id,
    customerId: document.customer_id,
    name: document.file_name,
    type: document.file_type,
    bytes: document.byte_size,
    storagePath: document.storage_path,
  };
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

function typeFromFileName(
  input: Record<string, unknown>,
): string {
  const fileName = input.file_name;

  if (typeof fileName !== 'string') {
    throw new CrmDocumentError(
      400,
      'A file name is required.',
    );
  }

  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith('.pdf')) {
    return PDF_TYPE;
  }

  if (lowerName.endsWith('.docx')) {
    return DOCX_TYPE;
  }

  throw new CrmDocumentError(
    400,
    'Only PDF and Microsoft Word (.docx) documents are supported.',
  );
}

function validFile(
  type: string,
  bytes: Buffer,
): boolean {
  if (type === PDF_TYPE) {
    return (
      bytes.subarray(0, 5).toString('ascii') === '%PDF-'
    );
  }

  if (type === DOCX_TYPE) {
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04
    );
  }

  return false;
}

function contentDispositionFileName(name: string): string {
  return encodeURIComponent(name).replace(
    /[!'()*]/g,
    (character) =>
      `%${character
        .charCodeAt(0)
        .toString(16)
        .toUpperCase()}`,
  );
}

crmDocumentsRouter.use(requireAuth);

crmDocumentsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

crmDocumentsRouter.get(
  '/customers/:customerId/documents',
  endpoint(async (req, res) => {
    noQuery(req);

    res.json(
      await rpc(req, 'document.list', {
        customer_id: id(req, 'customerId'),
      }),
    );
  }),
);

crmDocumentsRouter.post(
  '/customers/:customerId/documents/prepare',
  endpoint(async (req, res) => {
    noQuery(req);

    const input = body(req);

    res.status(201).json(
      await rpc(req, 'document.prepare', {
        ...input,
        customer_id: id(req, 'customerId'),
        file_type: typeFromFileName(input),
      }),
    );
  }),
);

crmDocumentsRouter.put(
  '/customers/:customerId/documents/:documentId/content',
  express.raw({
    type: 'application/octet-stream',
    limit: '10mb',
  }),
  endpoint(async (req, res) => {
    noQuery(req);

    if (!Buffer.isBuffer(req.body)) {
      throw new CrmDocumentError(
        400,
        'Send file bytes with Content-Type: application/octet-stream.',
      );
    }

    const customerId = id(req, 'customerId');

    const document = documentFrom(
      await rpc(req, 'document.upload_info', {
        id: id(req, 'documentId'),
      }),
    );

    if (document.customerId !== customerId) {
      throw new CrmDocumentError(
        404,
        'Document not found for this client.',
      );
    }

    if (req.body.length !== document.bytes) {
      throw new CrmDocumentError(
        400,
        'File size does not match the reservation.',
      );
    }

    if (!validFile(document.type, req.body)) {
      throw new CrmDocumentError(
        400,
        'File content does not match the selected file type.',
      );
    }

    const { error } = await storageClient
      .storage
      .from(BUCKET)
      .upload(document.storagePath, req.body, {
        cacheControl: '0',
        contentType: document.type,
        upsert: false,
      });

    if (error) {
      throw new CrmDocumentError(
        502,
        `The upload did not finish: ${error.message}`,
      );
    }

    res.status(201).json({
      uploaded: true,
    });
  }),
);

crmDocumentsRouter.post(
  '/customers/:customerId/documents/:documentId/complete',
  endpoint(async (req, res) => {
    noQuery(req);

    if (Object.keys(body(req)).length > 0) {
      throw new CrmDocumentError(
        400,
        'Send an empty JSON object.',
      );
    }

    const customerId = id(req, 'customerId');

    const result = await rpc(req, 'document.complete', {
      id: id(req, 'documentId'),
    });

    const document = documentFrom(result);

    if (document.customerId !== customerId) {
      throw new CrmDocumentError(
        404,
        'Document not found for this client.',
      );
    }

    res.json(result);
  }),
);

crmDocumentsRouter.post(
  '/customers/:customerId/documents/:documentId/cancel',
  endpoint(async (req, res) => {
    noQuery(req);

    if (Object.keys(body(req)).length > 0) {
      throw new CrmDocumentError(
        400,
        'Send an empty JSON object.',
      );
    }

    const customerId = id(req, 'customerId');

    const result = await rpc(req, 'document.cancel', {
      id: id(req, 'documentId'),
    });

    const document = documentFrom(result);

    if (document.customerId !== customerId) {
      throw new CrmDocumentError(
        404,
        'Document not found for this client.',
      );
    }

    const { error } = await storageClient
      .storage
      .from(BUCKET)
      .remove([document.storagePath]);

    res.json({
      cancelled: true,
      cleanup_pending: Boolean(error),
    });
  }),
);

crmDocumentsRouter.get(
  '/customers/:customerId/documents/:documentId/download',
  endpoint(async (req, res) => {
    noQuery(req);

    const customerId = id(req, 'customerId');

    const document = documentFrom(
      await rpc(req, 'document.download_info', {
        id: id(req, 'documentId'),
      }),
    );

    if (document.customerId !== customerId) {
      throw new CrmDocumentError(
        404,
        'Document not found for this client.',
      );
    }

    const { data, error } = await storageClient
      .storage
      .from(BUCKET)
      .download(document.storagePath);

    if (error || !data) {
      throw new CrmDocumentError(
        502,
        'Document download failed. Please try again.',
      );
    }

    res.set('Content-Type', document.type);
    res.set(
      'Content-Disposition',
      `attachment; filename="document"; filename*=UTF-8''${contentDispositionFileName(
        document.name,
      )}`,
    );
    res.set('X-Content-Type-Options', 'nosniff');

    res.send(Buffer.from(await data.arrayBuffer()));
  }),
);

crmDocumentsRouter.delete(
  '/customers/:customerId/documents/:documentId',
  endpoint(async (req, res) => {
    noQuery(req);

    const customerId = id(req, 'customerId');
    const documentId = id(req, 'documentId');

    const document = documentFrom(
      await deleteRpc(
        req,
        'info',
        customerId,
        documentId,
      ),
    );

    const { error } = await storageClient
      .storage
      .from(BUCKET)
      .remove([document.storagePath]);

    if (error) {
      throw new CrmDocumentError(
        502,
        'The document file could not be removed. Please try again.',
      );
    }

    await deleteRpc(
      req,
      'delete',
      customerId,
      documentId,
    );

    res.json({
      deleted: true,
    });
  }),
);

crmDocumentsRouter.use(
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

    if (error instanceof CrmDocumentError) {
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
        'Client documents are temporarily unavailable.',
    });
  },
);