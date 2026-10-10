import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  reportLabel,
  reportMoney,
} from '../../lib/reportsApi';

import type { ReportData } from '../../lib/reportsApi';

function monthLabel(value: string) {
  const date = new Date(`${value}-01T00:00:00Z`);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-ZA', {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      });
}

function compactMoney(value: number) {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

const tooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  boxShadow: 'var(--shadow-md)',
  color: 'var(--text)',
  fontSize: 'var(--text-small)',
};

export function CashMovementChart({
  monthly,
}: {
  monthly: ReportData['monthly'];
}) {
  if (!monthly.length) {
    return (
      <p className="reports__notice">
        No cash activity is available for this period.
      </p>
    );
  }

  const data = monthly.map((row) => ({
    month: monthLabel(row.month),
    cashIn: Number(row.cash_in),
    cashOut: Number(row.cash_out),
  }));

  return (
    <div
      className="reports__chart-canvas"
      role="img"
      aria-label="Monthly cash received and cash paid chart"
    >
      <ResponsiveContainer width="100%" height={300}>
        <LineChart
          data={data}
          margin={{
            top: 12,
            right: 18,
            bottom: 4,
            left: 8,
          }}
        >
          <CartesianGrid
            stroke="var(--border)"
            strokeDasharray="3 3"
            vertical={false}
          />

          <XAxis
            dataKey="month"
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={{
              stroke: 'var(--border)',
            }}
            tickLine={false}
          />

          <YAxis
            tickFormatter={(value) =>
              compactMoney(Number(value))
            }
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={false}
            tickLine={false}
            width={76}
          />

          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value, name) => [
              reportMoney(Number(value)),
              name === 'cashIn'
                ? 'Cash received'
                : 'Cash paid',
            ]}
          />

          <Legend
            formatter={(value) =>
              value === 'cashIn'
                ? 'Cash received'
                : 'Cash paid'
            }
          />

          <Line
            type="monotone"
            dataKey="cashIn"
            stroke="var(--viz-3)"
            strokeWidth={3}
            dot={{
              r: 3,
              fill: 'var(--viz-3)',
            }}
            activeDot={{ r: 5 }}
          />

          <Line
            type="monotone"
            dataKey="cashOut"
            stroke="var(--viz-5)"
            strokeWidth={3}
            dot={{
              r: 3,
              fill: 'var(--viz-5)',
            }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusBarChart({
  counts,
}: {
  counts: Record<string, number>;
}) {
  const data = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name: reportLabel(name),
      count,
    }));

  if (!data.length) {
    return (
      <p className="reports__notice">
        No status information is available.
      </p>
    );
  }

  const height = Math.max(220, data.length * 42);

  return (
    <div
      className="reports__chart-canvas"
      role="img"
      aria-label="Record count grouped by status"
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{
            top: 8,
            right: 20,
            bottom: 4,
            left: 16,
          }}
        >
          <CartesianGrid
            stroke="var(--border)"
            strokeDasharray="3 3"
            horizontal={false}
          />

          <XAxis
            type="number"
            allowDecimals={false}
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={{
              stroke: 'var(--border)',
            }}
            tickLine={false}
          />

          <YAxis
            type="category"
            dataKey="name"
            width={110}
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={false}
            tickLine={false}
          />

          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => [
              Number(value),
              'Records',
            ]}
          />

          <Bar
            dataKey="count"
            fill="var(--viz-1)"
            radius={[0, 5, 5, 0]}
            maxBarSize={24}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyRecordsChart({
  monthly,
}: {
  monthly: ReportData['monthly'];
}) {
  if (!monthly.length) {
    return (
      <p className="reports__notice">
        No monthly activity is available for this period.
      </p>
    );
  }

  const data = monthly.map((row) => ({
    month: monthLabel(row.month),
    records: row.records,
  }));

  return (
    <div
      className="reports__chart-canvas"
      role="img"
      aria-label="Monthly record count chart"
    >
      <ResponsiveContainer width="100%" height={280}>
        <BarChart
          data={data}
          margin={{
            top: 12,
            right: 18,
            bottom: 4,
            left: 0,
          }}
        >
          <CartesianGrid
            stroke="var(--border)"
            strokeDasharray="3 3"
            vertical={false}
          />

          <XAxis
            dataKey="month"
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={{
              stroke: 'var(--border)',
            }}
            tickLine={false}
          />

          <YAxis
            allowDecimals={false}
            tick={{
              fill: 'var(--text-secondary)',
              fontSize: 12,
            }}
            axisLine={false}
            tickLine={false}
            width={36}
          />

          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value) => [
              Number(value),
              'Records',
            ]}
          />

          <Bar
            dataKey="records"
            fill="var(--viz-2)"
            radius={[5, 5, 0, 0]}
            maxBarSize={42}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}