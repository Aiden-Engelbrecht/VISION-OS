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

export const employeePayslipsRouter = Router();

const BUCKET = 'vision-employee-payslips';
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

class PayslipError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'PayslipError';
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
    throw new PayslipError(401, 'Please sign in again.');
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
    throw new PayslipError(400, 'Invalid record ID.');
  }

  return Number(value);
}

function noQuery(req: Request): void {
  if (Object.keys(req.query).length > 0) {
    throw new PayslipError(400, 'This endpoint does not accept query parameters.');
  }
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
    'employee_payslip_workspace',
    {
      p_operation: operation,
      p_input: input,
    },
  );

  if (error) {
    const status = statusFor(error.code);
    throw new PayslipError(
      status,
      error.code?.startsWith('PT')
        ? error.message
        : status === 409
          ? 'A payslip already exists for this employee and period.'
          : 'Payslips are temporarily unavailable.',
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

function payslipFrom(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.payslip)) {
    throw new PayslipError(502, 'Unexpected payslip response.');
  }

  const payslip = value.payslip;

  if (
    typeof payslip.payslip_id !== 'number' ||
    typeof payslip.file_name !== 'string' ||
    typeof payslip.storage_path !== 'string' ||
    typeof payslip.byte_size !== 'number'
  ) {
    throw new PayslipError(502, 'Unexpected payslip metadata.');
  }

  return payslip;
}

function safeName(name: string): string {
  return encodeURIComponent(name).replace(
    /[!'()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

employeePayslipsRouter.use(requireAuth);
employeePayslipsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

employeePayslipsRouter.get(
  '/',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'payslip.list', {}));
  }),
);

employeePayslipsRouter.get(
  '/accounts',
  endpoint(async (req, res) => {
    noQuery(req);
    res.json(await rpc(req, 'accounts.list', {}));
  }),
);

employeePayslipsRouter.patch(
  '/employees/:employeeId/account',
  endpoint(async (req, res) => {
    noQuery(req);

    if (!isObject(req.body)) {
      throw new PayslipError(400, 'Send a JSON object.');
    }

    const linkedUserId = req.body.linked_user_id;

    if (
      linkedUserId !== null &&
      (!Number.isInteger(linkedUserId) ||
        (linkedUserId as number) < 1)
    ) {
      throw new PayslipError(400, 'Choose a valid account.');
    }

    res.json(
      await rpc(req, 'account.link', {
        employee_id: id(req, 'employeeId'),
        linked_user_id: linkedUserId,
      }),
    );
  }),
);

employeePayslipsRouter.post(
  '/',
  express.raw({
    type: 'application/octet-stream',
    limit: '10mb',
  }),
  endpoint(async (req, res) => {
    noQuery(req);

    if (!Buffer.isBuffer(req.body) || req.body.length < 1) {
      throw new PayslipError(400, 'Choose a non-empty PDF file.');
    }

    if (req.body.length > MAX_SIZE) {
      throw new PayslipError(413, 'Payslip files must be 10 MiB or smaller.');
    }

    if (req.body.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new PayslipError(400, 'The selected file is not a valid PDF.');
    }

    const employeeIdHeader = req.get('x-employee-id') ?? '';
    const periodHeader = req.get('x-pay-period') ?? '';
    const encodedName = req.get('x-file-name') ?? '';

    if (!/^[1-9]\d*$/.test(employeeIdHeader)) {
      throw new PayslipError(400, 'Choose an employee.');
    }

    if (!/^\d{4}-\d{2}$/.test(periodHeader)) {
      throw new PayslipError(400, 'Choose a valid pay month.');
    }

    let fileName: string;
    try {
      fileName = decodeURIComponent(encodedName);
    } catch {
      throw new PayslipError(400, 'The file name is invalid.');
    }

    const prepared = await rpc(req, 'payslip.prepare', {
      employee_id: Number(employeeIdHeader),
      pay_period: `${periodHeader}-01`,
      file_name: fileName,
      byte_size: req.body.length,
    });

    const payslip = payslipFrom(prepared);

    const { error: uploadError } = await storage
      .storage
      .from(BUCKET)
      .upload(payslip.storage_path as string, req.body, {
        cacheControl: '0',
        contentType: 'application/pdf',
        upsert: false,
      });

    if (uploadError) {
      await rpc(req, 'payslip.cancel', {
        payslip_id: payslip.payslip_id,
      });

      throw new PayslipError(502, 'The payslip could not be uploaded.');
    }

    try {
      await rpc(req, 'payslip.complete', {
        payslip_id: payslip.payslip_id,
      });
      res.status(201).json({ uploaded: true });
    } catch (error) {
      await storage.storage.from(BUCKET).remove([
        payslip.storage_path as string,
      ]);
      throw error;
    }
  }),
);

employeePayslipsRouter.get(
  '/:payslipId/download',
  endpoint(async (req, res) => {
    noQuery(req);

    const result = await rpc(req, 'payslip.download_info', {
      payslip_id: id(req, 'payslipId'),
    });

    const payslip = payslipFrom(result);

    const { data, error } = await storage
      .storage
      .from(BUCKET)
      .download(payslip.storage_path as string);

    if (error || !data) {
      throw new PayslipError(502, 'The payslip could not be downloaded.');
    }

    res.set('Content-Type', 'application/pdf');
    res.set(
      'Content-Disposition',
      `attachment; filename="payslip.pdf"; filename*=UTF-8''${safeName(
        payslip.file_name as string,
      )}`,
    );
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(await data.arrayBuffer()));
  }),
);

employeePayslipsRouter.use(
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

    if (error instanceof PayslipError) {
      res.status(error.status).json({ error: error.message });
      return;
    }

    if (isObject(error) && error.type === 'entity.too.large') {
      res.status(413).json({
        error: 'Payslip files must be 10 MiB or smaller.',
      });
      return;
    }

    res.status(503).json({
      error: 'Payslips are temporarily unavailable.',
    });
  },
);