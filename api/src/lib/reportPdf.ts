import { existsSync } from 'node:fs';

import PDFDocument from 'pdfkit';

type Scalar =
  | string
  | number
  | boolean
  | null;

export type ReportPdfInput = {
  report_id: number;
  title: string;
  report_type: string;
  generated_at: string;

  snapshot: {
    business_name: string;
    as_of: string;
    date_basis: string;

    filters: Record<
      string,
      Scalar
    >;

    columns: string[];

    summary: {
      total: number;
      overdue: number;

      by_status: Record<
        string,
        number
      >;

      paid_amount: string;
      outstanding_amount: string;
      cash_in: string;
      cash_out: string;
      net_cash_movement: string;
    };

    rows: Array<
      Record<string, Scalar>
    >;
  };
};

export class ReportPdfConfigurationError extends Error {
  constructor(message: string) {
    super(message);

    this.name =
      'ReportPdfConfigurationError';
  }
}

const colours = {
  forest: '#0F2E22',
  olive: '#636952',
  sage: '#A8B08C',
  cream: '#FDFAF4',
  background: '#F5EFE4',
  sand: '#D9C8B4',
  text: '#17231D',
  muted: '#5E665D',
  white: '#FFFFFF',
};

const moneyColumns =
  new Set([
    'amount',
    'paid_amount',
    'outstanding_amount',
    'cash_in',
    'cash_out',
    'budget',
  ]);

function label(value: string) {
  return value
    .replaceAll('_', ' ')
    .replace(
      /\b\w/g,
      (letter) =>
        letter.toUpperCase(),
    );
}

function formatDate(
  value: string,
) {
  const date =
    new Date(value);

  return Number.isNaN(
    date.getTime(),
  )
    ? value
    : date.toLocaleDateString(
        'en-ZA',
        {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          timeZone:
            'Africa/Johannesburg',
        },
      );
}

function formatDateTime(
  value: string,
) {
  const date =
    new Date(value);

  return Number.isNaN(
    date.getTime(),
  )
    ? value
    : date.toLocaleString(
        'en-ZA',
        {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone:
            'Africa/Johannesburg',
          timeZoneName: 'short',
        },
      );
}

function money(
  value: string | number,
) {
  const parsed =
    Number(value);

  if (
    !Number.isFinite(parsed)
  ) {
    return String(value);
  }

  return new Intl.NumberFormat(
    'en-ZA',
    {
      style: 'currency',
      currency: 'ZAR',
    },
  ).format(parsed);
}

function cellText(
  column: string,
  value: Scalar,
) {
  if (
    value === null ||
    value === ''
  ) {
    return '—';
  }

  if (
    typeof value === 'boolean'
  ) {
    return value ? 'Yes' : 'No';
  }

  if (
    moneyColumns.has(column)
  ) {
    return money(value);
  }

  if (
    column.endsWith('_at') ||
    column.endsWith('_date') ||
    column ===
      'interaction_date'
  ) {
    return formatDate(
      String(value),
    );
  }

  return String(value);
}

function summaryItems(
  report: ReportPdfInput,
) {
  const summary =
    report.snapshot.summary;

  const items: Array<{
    label: string;
    value: string;
  }> = [
    {
      label: 'Total records',
      value: String(
        summary.total,
      ),
    },
  ];

  if (
    [
      'invoices',
      'tasks',
      'compliance',
      'actions',
    ].includes(
      report.report_type,
    )
  ) {
    items.push({
      label: 'Overdue items',
      value: String(
        summary.overdue,
      ),
    });
  }

  if (
    report.report_type ===
    'cash'
  ) {
    items.push(
      {
        label:
          'Cash received',
        value: money(
          summary.cash_in,
        ),
      },
      {
        label: 'Cash paid',
        value: money(
          summary.cash_out,
        ),
      },
      {
        label:
          'Net movement',
        value: money(
          summary.net_cash_movement,
        ),
      },
    );
  }

  if (
    report.report_type ===
    'invoices'
  ) {
    items.push(
      {
        label: 'Paid',
        value: money(
          summary.paid_amount,
        ),
      },
      {
        label:
          'Outstanding',
        value: money(
          summary.outstanding_amount,
        ),
      },
    );
  }

  return items.slice(0, 4);
}

export async function renderReportPdf(
  report: ReportPdfInput,
): Promise<Buffer> {
  const font =
    process.env
      .REPORT_FONT_PATH;

  if (
    !font ||
    !existsSync(font)
  ) {
    throw new ReportPdfConfigurationError(
      'PDF font is not configured. Set REPORT_FONT_PATH on the API server.',
    );
  }

  return new Promise(
    (resolve, reject) => {
      const landscape =
        report.snapshot
          .columns.length > 6;

      const doc =
        new PDFDocument({
          size: 'A4',

          layout: landscape
            ? 'landscape'
            : 'portrait',

          margins: {
            top: 36,
            right: 36,
            bottom: 54,
            left: 36,
          },

          font,
          bufferPages: true,

          info: {
            Title:
              report.title,

            Author:
              'VISION-OS',

            Subject:
              `${label(
                report.report_type,
              )} operational report`,
          },
        });

      const chunks:
        Buffer[] = [];

      let bytes = 0;

      doc.on(
        'data',
        (chunk: Buffer) => {
          bytes +=
            chunk.length;

          if (
            bytes >
            16 *
              1024 *
              1024
          ) {
            doc.destroy(
              new Error(
                'PDF exceeds 16 MiB.',
              ),
            );

            return;
          }

          chunks.push(chunk);
        },
      );

      doc.on(
        'error',
        reject,
      );

      doc.on(
        'end',
        () => {
          resolve(
            Buffer.concat(
              chunks,
            ),
          );
        },
      );

      function pageWidth() {
        return (
          doc.page.width -
          doc.page.margins
            .left -
          doc.page.margins
            .right
        );
      }

      function contentBottom() {
        return (
          doc.page.height -
          doc.page.margins
            .bottom -
          16
        );
      }

      function drawHeader(
        continued = false,
      ) {
        const left =
          doc.page.margins
            .left;

        const width =
          pageWidth();

        doc
          .save()
          .roundedRect(
            left,
            30,
            width,
            48,
            7,
          )
          .fill(
            colours.forest,
          )
          .restore();

        doc
          .fillColor(
            colours.white,
          )
          .fontSize(16)
          .text(
            'VISION-OS',
            left + 16,
            45,
            {
              lineBreak:
                false,
            },
          );

        doc
          .fillColor(
            colours.sage,
          )
          .fontSize(8)
          .text(
            'BUSINESS OPERATIONS REPORT',
            left + 130,
            49,
            {
              width:
                width - 146,

              align:
                'right',

              lineBreak:
                false,
            },
          );

        doc.y = 94;

        if (continued) {
          doc
            .fillColor(
              colours.text,
            )
            .fontSize(10)
            .text(
              `${report.title} — continued`,
            );

          doc.moveDown(0.8);
        }
      }

      function addPage() {
        doc.addPage();
        drawHeader(true);
      }

      function drawFooter(
        pageNumber: number,
        pageCount: number,
      ) {
        const left =
          doc.page.margins
            .left;

        const width =
          pageWidth();

        const y =
          doc.page.height - 38;

        doc
          .save()
          .moveTo(
            left,
            y - 8,
          )
          .lineTo(
            left + width,
            y - 8,
          )
          .strokeColor(
            colours.sand,
          )
          .lineWidth(0.5)
          .stroke()
          .restore();

        doc
          .fillColor(
            colours.muted,
          )
          .fontSize(7)
          .text(
            'Generated by VISION-OS. Operational summary; not a certified financial statement.',
            left,
            y,
            {
              width:
                width - 90,

              lineBreak:
                false,
            },
          );

        doc.text(
          `Page ${pageNumber} of ${pageCount}`,
          left + width - 90,
          y,
          {
            width: 90,
            align: 'right',
            lineBreak: false,
          },
        );
      }

      drawHeader();

      doc
        .fillColor(
          colours.text,
        )
        .fontSize(20)
        .text(report.title);

      doc
        .fillColor(
          colours.muted,
        )
        .fontSize(10)
        .text(
          `${report.snapshot.business_name} · ${label(
            report.report_type,
          )} report · #${report.report_id}`,
        );

      doc.moveDown(0.4);

      const from =
        report.snapshot
          .filters
          .from_date;

      const to =
        report.snapshot
          .filters
          .to_date;

      const period =
        typeof from ===
          'string' &&
        typeof to ===
          'string'
          ? `${formatDate(
              from,
            )} – ${formatDate(
              to,
            )}`
          : 'All available dates';

      doc
        .fontSize(8.5)
        .fillColor(
          colours.muted,
        )
        .text(
          `Reporting period: ${period}`,
        )
        .text(
          `Generated: ${formatDateTime(
            report.generated_at,
          )}`,
        )
        .text(
          `Date basis: ${label(
            report.snapshot
              .date_basis,
          )}`,
        );

      doc.moveDown(1.1);

      const items =
        summaryItems(report);

      const gap = 10;

      const boxWidth =
        (pageWidth() -
          gap *
            (items.length -
              1)) /
        items.length;

      const boxTop = doc.y;

      items.forEach(
        (item, index) => {
          const x =
            doc.page.margins
              .left +
            index *
              (boxWidth +
                gap);

          doc
            .save()
            .roundedRect(
              x,
              boxTop,
              boxWidth,
              58,
              6,
            )
            .fillAndStroke(
              colours.cream,
              colours.sand,
            )
            .restore();

          doc
            .fillColor(
              colours.muted,
            )
            .fontSize(7)
            .text(
              item.label.toUpperCase(),
              x + 10,
              boxTop + 10,
              {
                width:
                  boxWidth -
                  20,

                characterSpacing:
                  0.5,
              },
            );

          doc
            .fillColor(
              colours.text,
            )
            .fontSize(13)
            .text(
              item.value,
              x + 10,
              boxTop + 29,
              {
                width:
                  boxWidth -
                  20,

                ellipsis:
                  true,
              },
            );
        },
      );

      doc.y =
        boxTop + 76;

      doc
        .fillColor(
          colours.text,
        )
        .fontSize(12)
        .text(
          'Report details',
        );

      doc.moveDown(0.55);

      if (
        !report.snapshot
          .rows.length
      ) {
        doc
          .fillColor(
            colours.muted,
          )
          .fontSize(10)
          .text(
            'No records matched the selected filters.',
          );
      } else {
        const columns =
          report.snapshot
            .columns;

        const tableLeft =
          doc.page.margins
            .left;

        const tableWidth =
          pageWidth();

        const columnWidth =
          tableWidth /
          Math.max(
            1,
            columns.length,
          );

        const headerHeight =
          30;

        const tableFontSize =
          columns.length > 8
            ? 6.5
            : 7.5;

        function drawTableHeader() {
          const y = doc.y;

          doc
            .save()
            .rect(
              tableLeft,
              y,
              tableWidth,
              headerHeight,
            )
            .fill(
              colours.forest,
            )
            .restore();

          columns.forEach(
            (
              column,
              index,
            ) => {
              doc
                .fillColor(
                  colours.white,
                )
                .fontSize(
                  tableFontSize,
                )
                .text(
                  label(
                    column,
                  ),

                  tableLeft +
                    index *
                      columnWidth +
                    5,

                  y + 9,

                  {
                    width:
                      columnWidth -
                      10,

                    height:
                      headerHeight -
                      12,

                    ellipsis:
                      true,
                  },
                );
            },
          );

          doc.y =
            y + headerHeight;
        }

        drawTableHeader();

        report.snapshot.rows.forEach(
          (
            row,
            rowIndex,
          ) => {
            const values =
              columns.map(
                (column) =>
                  cellText(
                    column,
                    row[
                      column
                    ] ?? null,
                  ),
              );

            const heights =
              values.map(
                (value) =>
                  doc.heightOfString(
                    value,
                    {
                      width:
                        columnWidth -
                        10,

                      height: 48,
                    },
                  ),
              );

            const rowHeight =
              Math.min(
                58,

                Math.max(
                  28,

                  ...heights.map(
                    (height) =>
                      height + 12,
                  ),
                ),
              );

            if (
              doc.y +
                rowHeight >
              contentBottom()
            ) {
              addPage();
              drawTableHeader();
            }

            const y = doc.y;

            if (
              rowIndex % 2 ===
              1
            ) {
              doc
                .save()
                .rect(
                  tableLeft,
                  y,
                  tableWidth,
                  rowHeight,
                )
                .fill(
                  colours.background,
                )
                .restore();
            }

            columns.forEach(
              (
                column,
                index,
              ) => {
                const numeric =
                  moneyColumns.has(
                    column,
                  );

                doc
                  .fillColor(
                    colours.text,
                  )
                  .fontSize(
                    tableFontSize,
                  )
                  .text(
                    values[
                      index
                    ] ?? '—',

                    tableLeft +
                      index *
                        columnWidth +
                      5,

                    y + 6,

                    {
                      width:
                        columnWidth -
                        10,

                      height:
                        rowHeight -
                        10,

                      ellipsis:
                        true,

                      align:
                        numeric
                          ? 'right'
                          : 'left',
                    },
                  );
              },
            );

            doc
              .save()
              .moveTo(
                tableLeft,
                y +
                  rowHeight,
              )
              .lineTo(
                tableLeft +
                  tableWidth,

                y +
                  rowHeight,
              )
              .strokeColor(
                colours.sand,
              )
              .lineWidth(
                0.35,
              )
              .stroke()
              .restore();

            doc.y =
              y + rowHeight;
          },
        );
      }

      const range =
        doc.bufferedPageRange();

      for (
        let index =
          range.start;

        index <
        range.start +
          range.count;

        index += 1
      ) {
        doc.switchToPage(
          index,
        );

        drawFooter(
          index -
            range.start +
            1,

          range.count,
        );
      }

      doc.end();
    },
  );
}