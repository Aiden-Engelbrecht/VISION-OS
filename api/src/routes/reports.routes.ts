import { Router } from 'express';
import type { Request, Response } from 'express';

import { rateLimit } from 'express-rate-limit';
import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { z } from 'zod';

import { requireAuth } from '../middleware/requireAuth.js';
import { supabaseForUser } from '../lib/supabaseForUser.js';

export const reportsRouter = Router();

class ReportsError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ReportsError';
  }
}

const scalar = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const recordSchema = z.object({
  report_id: z.number().int().positive(),
  title: z.string(),
  report_type: z.string(),
  generated_at: z.string(),

  snapshot: z.object({
    business_name: z.string(),
    as_of: z.string(),
    date_basis: z.string(),

    filters: z.record(z.string(), scalar),
    columns: z.array(z.string()),

    summary: z.object({
      total: z.number().int().nonnegative(),
      overdue: z.number().int().nonnegative(),

      by_status: z.record(
        z.string(),
        z.number(),
      ),

      paid_amount: z.string(),
      outstanding_amount: z.string(),
      cash_in: z.string(),
      cash_out: z.string(),
      net_cash_movement: z.string(),
    }),

    rows: z.array(
      z.record(z.string(), scalar),
    ),
  }),
});

type SavedReport = z.infer<typeof recordSchema>;

reportsRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

reportsRouter.use(requireAuth);

reportsRouter.use(
  rateLimit({
    windowMs: 60_000,
    limit: 90,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
      error:
        'Too many report requests. Try again in a minute.',
    },
  }),
);

const heavyLimit = rateLimit({
  windowMs: 60_000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    error:
      'Too many generations or exports. Try again in a minute.',
  },
});

function query(
  req: Request,
): Record<string, string> {
  const output: Record<string, string> = {};

  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      throw new ReportsError(
        400,
        'Query parameters must occur once and contain text.',
      );
    }

    output[key] = value;
  }

  return output;
}

function reportId(req: Request) {
  const value = req.params.id;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,9}$/.test(value) ||
    Number(value) > 2147483647
  ) {
    throw new ReportsError(
      400,
      'Invalid report ID.',
    );
  }

  return Number(value);
}

async function rpc(
  req: Request,
  operation: string,
  input: unknown,
) {
  const match = /^Bearer\s+(\S+)$/i.exec(
    req.headers.authorization ?? '',
  );

  if (!match) {
    throw new ReportsError(
      401,
      'Please sign in.',
    );
  }

  const { data, error } = await supabaseForUser(
    match[1],
  ).rpc('reports_workspace', {
    p_operation: operation,
    p_input: input,
  });

  if (error) {
    const codes: Record<string, number> = {
      PT400: 400,
      PT401: 401,
      PT403: 403,
      PT404: 404,
      PT409: 409,
      PT429: 429,

      '42501': 403,
      '23505': 409,
      '40001': 409,
      '40P01': 409,
    };

    throw new ReportsError(
      codes[error.code] ?? 502,

      error.code.startsWith('PT')
        ? error.message
        : 'Reports request failed. Refresh and check saved reports before retrying.',

      { cause: error },
    );
  }

  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data)
  ) {
    throw new ReportsError(
      502,
      'The database returned an unexpected response.',
    );
  }

  return data as Record<string, unknown>;
}

function fail(
  res: Response,
  error: unknown,
) {
  if (error instanceof ReportsError) {
    res.status(error.status).json({
      error: error.message,
    });

    return;
  }

  console.error(
    'Reports request failed:',
    error instanceof Error
      ? error.message
      : 'Unknown error',
  );

  res.status(502).json({
    error:
      'Reports service unavailable. Check saved reports before repeating a generation.',
  });
}

function label(key: string) {
  return key.replaceAll('_', ' ');
}

function text(value: unknown) {
  return value === null || value === undefined
    ? ''
    : String(value);
}

function csvCell(value: unknown) {
  let output = text(value).replace(/\u0000/g, '');

  // Prevent formula-like values from becoming spreadsheet formulas.
  if (
    /^[\s\uFEFF]*[=+@\-]/u.test(output) ||
    /^[\t\r\n]/.test(output)
  ) {
    output = `'${output}`;
  }

  return `"${output.replaceAll('"', '""')}"`;
}

function csv(report: SavedReport) {
  const columns = report.snapshot.columns;

  return (
    '\uFEFF' +
    [
      columns.map(csvCell).join(','),

      ...report.snapshot.rows.map((row) =>
        columns
          .map((column) => csvCell(row[column]))
          .join(','),
      ),
    ].join('\r\n') +
    '\r\n'
  );
}

async function pdf(
  report: SavedReport,
): Promise<Buffer> {
  const font = process.env.REPORT_FONT_PATH;

  if (!font || !existsSync(font)) {
    throw new ReportsError(
      503,
      'PDF font is not configured. Set REPORT_FONT_PATH on the API server.',
    );
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 42,
      font,

      info: {
        Title: report.title,
        Author: 'VISION-OS',
      },
    });

    const chunks: Buffer[] = [];
    let bytes = 0;

    doc.on('data', (chunk: Buffer) => {
      bytes += chunk.length;

      if (bytes > 16 * 1024 * 1024) {
        doc.destroy(
          new Error('PDF exceeds 16 MiB.'),
        );

        return;
      }

      chunks.push(chunk);
    });

    doc.on('error', reject);

    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });

    doc
      .fontSize(20)
      .fillColor('#54218c')
      .text('VISION-OS');

    doc
      .fontSize(16)
      .fillColor('#251d35')
      .text(report.title);

    doc
      .fontSize(10)
      .text(report.snapshot.business_name);

    doc.text(
      `Report ${report.report_id} | ${report.report_type}`,
    );

    doc.text(
      `Snapshot: ${report.snapshot.as_of}`,
    );

    doc.text(
      `Date filter applies to: ${label(
        report.snapshot.date_basis,
      )}`,
    );

    doc.text(
      `Filters: ${JSON.stringify(
        report.snapshot.filters,
      )}`,
    );

    doc.moveDown();

    doc.fontSize(12).text('Summary');

    doc.fontSize(10).text(
      `Records: ${report.snapshot.summary.total}`,
    );

    doc.text(
      `Overdue: ${report.snapshot.summary.overdue}`,
    );

    doc.text(
      `States: ${JSON.stringify(
        report.snapshot.summary.by_status,
      )}`,
    );

    if (report.report_type === 'cash') {
      doc.text(
        `Cash in: ZAR ${report.snapshot.summary.cash_in}`,
      );

      doc.text(
        `Cash out: ZAR ${report.snapshot.summary.cash_out}`,
      );

      doc.text(
        `Net cash movement: ZAR ${report.snapshot.summary.net_cash_movement}`,
      );
    }

    if (report.report_type === 'invoices') {
      doc.text(
        `Paid: ZAR ${report.snapshot.summary.paid_amount}`,
      );

      doc.text(
        `Outstanding: ZAR ${report.snapshot.summary.outstanding_amount}`,
      );
    }

    doc.moveDown();

    doc.text(
      'This is a saved operational snapshot. Date filters do not reconstruct historical balances.',
    );

    doc.moveDown();

    if (report.snapshot.rows.length === 0) {
      doc.text('No matching records.');
    }

    report.snapshot.rows.forEach((row, index) => {
      if (doc.y > doc.page.height - 140) {
        doc.addPage();
      }

      doc
        .fontSize(11)
        .fillColor('#54218c')
        .text(`Record ${index + 1}`);

      doc
        .fontSize(9)
        .fillColor('#251d35');

      for (const column of report.snapshot.columns) {
        doc.text(
          `${label(column)}: ${text(row[column]) || '-'}`,
        );
      }

      doc.moveDown();
    });

    doc.end();
  });
}

for (const operation of [
  'catalog',
  'dashboard',
  'preview',
  'history',
]) {
  reportsRouter.get(
    `/${operation}`,
    async (req, res) => {
      try {
        res.json(
          await rpc(
            req,
            operation,
            query(req),
          ),
        );
      } catch (error) {
        fail(res, error);
      }
    },
  );
}

reportsRouter.post(
  '/',
  heavyLimit,
  async (req, res) => {
    try {
      if (Object.keys(query(req)).length) {
        throw new ReportsError(
          400,
          'Do not supply query parameters for generation.',
        );
      }

      if (
        !req.body ||
        typeof req.body !== 'object' ||
        Array.isArray(req.body)
      ) {
        throw new ReportsError(
          400,
          'Expected a JSON object.',
        );
      }

      const result = await rpc(
        req,
        'generate',
        req.body,
      );

      res
        .status(result.replayed === true ? 200 : 201)
        .json(result);
    } catch (error) {
      fail(res, error);
    }
  },
);

reportsRouter.get(
  '/:id/export',
  heavyLimit,
  async (req, res) => {
    try {
      const values = query(req);

      if (
        Object.keys(values).some(
          (key) => key !== 'format',
        ) ||
        !['csv', 'pdf'].includes(values.format)
      ) {
        throw new ReportsError(
          400,
          'Use format=csv or format=pdf.',
        );
      }

      const result = await rpc(
        req,
        'export',
        { id: reportId(req) },
      );

      const parsed = recordSchema.safeParse(
        result.report,
      );

      if (!parsed.success) {
        throw new ReportsError(
          502,
          'Saved report response is invalid.',
          { cause: parsed.error },
        );
      }

      const report = parsed.data;

      const body =
        values.format === 'csv'
          ? Buffer.from(csv(report), 'utf8')
          : await pdf(report);

      // Recheck authorization after rendering.
      await rpc(
        req,
        'export',
        { id: report.report_id },
      );

      res.setHeader(
        'Content-Type',
        values.format === 'csv'
          ? 'text/csv; charset=utf-8'
          : 'application/pdf',
      );

      res.setHeader(
        'Content-Disposition',
        `attachment; filename="vision-report-${report.report_id}.${values.format}"`,
      );

      res.send(body);
    } catch (error) {
      fail(res, error);
    }
  },
);

reportsRouter.get(
  '/:id',
  async (req, res) => {
    try {
      if (Object.keys(query(req)).length) {
        throw new ReportsError(
          400,
          'Unexpected query parameters.',
        );
      }

      res.json(
        await rpc(
          req,
          'detail',
          { id: reportId(req) },
        ),
      );
    } catch (error) {
      fail(res, error);
    }
  },
);