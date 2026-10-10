import { Router } from 'express';

import type {
  Request,
  Response,
} from 'express';

import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';

import { requireAuth } from '../middleware/requireAuth.js';

import {
  ReportPdfConfigurationError,
  renderReportPdf,
} from '../lib/reportPdf.js';

import { supabaseForUser } from '../lib/supabaseForUser.js';

export const reportsRouter =
  Router();

class ReportsError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);

    this.name =
      'ReportsError';
  }
}

const scalar = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const recordSchema =
  z.object({
    report_id:
      z.number()
        .int()
        .positive(),

    title: z.string(),

    report_type:
      z.string(),

    generated_at:
      z.string(),

    snapshot: z.object({
      business_name:
        z.string(),

      as_of: z.string(),

      date_basis:
        z.string(),

      filters: z.record(
        z.string(),
        scalar,
      ),

      columns:
        z.array(
          z.string(),
        ),

      summary: z.object({
        total:
          z.number()
            .int()
            .nonnegative(),

        overdue:
          z.number()
            .int()
            .nonnegative(),

        by_status:
          z.record(
            z.string(),
            z.number(),
          ),

        paid_amount:
          z.string(),

        outstanding_amount:
          z.string(),

        cash_in:
          z.string(),

        cash_out:
          z.string(),

        net_cash_movement:
          z.string(),
      }),

      rows: z.array(
        z.record(
          z.string(),
          scalar,
        ),
      ),
    }),
  });

type SavedReport =
  z.infer<
    typeof recordSchema
  >;

reportsRouter.use(
  (_req, res, next) => {
    res.setHeader(
      'Cache-Control',
      'no-store',
    );

    res.setHeader(
      'X-Content-Type-Options',
      'nosniff',
    );

    next();
  },
);

reportsRouter.use(
  requireAuth,
);

reportsRouter.use(
  rateLimit({
    windowMs: 60_000,
    limit: 90,

    standardHeaders:
      true,

    legacyHeaders:
      false,

    message: {
      error:
        'Too many report requests. Try again in a minute.',
    },
  }),
);

const heavyLimit =
  rateLimit({
    windowMs: 60_000,
    limit: 12,

    standardHeaders:
      true,

    legacyHeaders:
      false,

    message: {
      error:
        'Too many generations or exports. Try again in a minute.',
    },
  });

function query(
  req: Request,
): Record<string, string> {
  const output:
    Record<string, string> =
      {};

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
      throw new ReportsError(
        400,
        'Query parameters must occur once and contain text.',
      );
    }

    output[key] =
      value;
  }

  return output;
}

function reportId(
  req: Request,
) {
  const value =
    req.params.id;

  if (
    typeof value !==
      'string' ||
    !/^[1-9]\d{0,9}$/.test(
      value,
    ) ||
    Number(value) >
      2147483647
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
  const match =
    /^Bearer\s+(\S+)$/i.exec(
      req.headers
        .authorization ?? '',
    );

  if (!match) {
    throw new ReportsError(
      401,
      'Please sign in.',
    );
  }

  const {
    data,
    error,
  } = await supabaseForUser(
    match[1],
  ).rpc(
    'reports_workspace',
    {
      p_operation:
        operation,

      p_input:
        input,
    },
  );

  if (error) {
    const codes:
      Record<string, number> =
        {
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
      codes[
        error.code
      ] ?? 502,

      error.code.startsWith(
        'PT',
      )
        ? error.message
        : 'Reports request failed. Refresh and check saved reports before retrying.',

      {
        cause: error,
      },
    );
  }

  if (
    !data ||
    typeof data !==
      'object' ||
    Array.isArray(data)
  ) {
    throw new ReportsError(
      502,
      'The database returned an unexpected response.',
    );
  }

  return data as Record<
    string,
    unknown
  >;
}

function fail(
  res: Response,
  error: unknown,
) {
  if (
    error instanceof
    ReportsError
  ) {
    res
      .status(error.status)
      .json({
        error:
          error.message,
      });

    return;
  }

  console.error(
    'Reports request failed:',

    error instanceof Error
      ? error.message
      : 'Unknown error',
  );

  res
    .status(502)
    .json({
      error:
        'Reports service unavailable. Check saved reports before repeating a generation.',
    });
}

function text(
  value: unknown,
) {
  return value === null ||
    value === undefined
    ? ''
    : String(value);
}

function csvCell(
  value: unknown,
) {
  let output =
    text(value).replace(
      /\u0000/g,
      '',
    );

  /*
   * Prevent values beginning
   * with spreadsheet formula
   * characters from becoming
   * executable formulas.
   */
  if (
    /^[\s\uFEFF]*[=+@\-]/u.test(
      output,
    ) ||
    /^[\t\r\n]/.test(
      output,
    )
  ) {
    output =
      `'${output}`;
  }

  return `"${output.replaceAll(
    '"',
    '""',
  )}"`;
}

function csv(
  report: SavedReport,
) {
  const columns =
    report.snapshot
      .columns;

  const lines = [
    columns
      .map(csvCell)
      .join(','),

    ...report.snapshot.rows.map(
      (row) =>
        columns
          .map(
            (column) =>
              csvCell(
                row[column],
              ),
          )
          .join(','),
    ),
  ];

  return (
    '\uFEFF' +
    lines.join('\r\n') +
    '\r\n'
  );
}

async function exportBody(
  format: string,
  report: SavedReport,
) {
  if (format === 'csv') {
    return Buffer.from(
      csv(report),
      'utf8',
    );
  }

  try {
    return await renderReportPdf(
      report,
    );
  } catch (error) {
    if (
      error instanceof
      ReportPdfConfigurationError
    ) {
      throw new ReportsError(
        503,
        error.message,
        {
          cause: error,
        },
      );
    }

    throw error;
  }
}

for (
  const operation of [
    'catalog',
    'dashboard',
    'preview',
    'history',
  ]
) {
  reportsRouter.get(
    `/${operation}`,

    async (
      req,
      res,
    ) => {
      try {
        const result =
          await rpc(
            req,
            operation,
            query(req),
          );

        res.json(result);
      } catch (error) {
        fail(
          res,
          error,
        );
      }
    },
  );
}

reportsRouter.post(
  '/',
  heavyLimit,

  async (
    req,
    res,
  ) => {
    try {
      if (
        Object.keys(
          query(req),
        ).length
      ) {
        throw new ReportsError(
          400,
          'Do not supply query parameters for generation.',
        );
      }

      if (
        !req.body ||
        typeof req.body !==
          'object' ||
        Array.isArray(
          req.body,
        )
      ) {
        throw new ReportsError(
          400,
          'Expected a JSON object.',
        );
      }

      const result =
        await rpc(
          req,
          'generate',
          req.body,
        );

      res
        .status(
          result.replayed ===
            true
            ? 200
            : 201,
        )
        .json(result);
    } catch (error) {
      fail(
        res,
        error,
      );
    }
  },
);

reportsRouter.get(
  '/:id/export',
  heavyLimit,

  async (
    req,
    res,
  ) => {
    try {
      const values =
        query(req);

      const validKeys =
        Object.keys(
          values,
        ).every(
          (key) =>
            key ===
            'format',
        );

      const validFormat =
        values.format ===
          'csv' ||
        values.format ===
          'pdf';

      if (
        !validKeys ||
        !validFormat
      ) {
        throw new ReportsError(
          400,
          'Use format=csv or format=pdf.',
        );
      }

      const result =
        await rpc(
          req,
          'export',
          {
            id: reportId(
              req,
            ),
          },
        );

      const parsed =
        recordSchema.safeParse(
          result.report,
        );

      if (!parsed.success) {
        throw new ReportsError(
          502,
          'Saved report response is invalid.',
          {
            cause:
              parsed.error,
          },
        );
      }

      const report =
        parsed.data;

      const body =
        await exportBody(
          values.format,
          report,
        );

      /*
       * Recheck authorization
       * after rendering so a
       * permission change cannot
       * race with a long export.
       */
      await rpc(
        req,
        'export',
        {
          id:
            report.report_id,
        },
      );

      res.setHeader(
        'Content-Type',

        values.format ===
          'csv'
          ? 'text/csv; charset=utf-8'
          : 'application/pdf',
      );

      res.setHeader(
        'Content-Disposition',

        `attachment; filename="vision-report-${report.report_id}.${values.format}"`,
      );

      res.setHeader(
        'Content-Length',
        String(body.length),
      );

      res.send(body);
    } catch (error) {
      fail(
        res,
        error,
      );
    }
  },
);

reportsRouter.get(
  '/:id',

  async (
    req,
    res,
  ) => {
    try {
      if (
        Object.keys(
          query(req),
        ).length
      ) {
        throw new ReportsError(
          400,
          'Unexpected query parameters.',
        );
      }

      const result =
        await rpc(
          req,
          'detail',
          {
            id: reportId(
              req,
            ),
          },
        );

      res.json(result);
    } catch (error) {
      fail(
        res,
        error,
      );
    }
  },
);