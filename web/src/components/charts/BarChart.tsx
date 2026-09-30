import './charts.css';

export type BarDatum = {
  label: string;
  value: number;
  displayValue: string;
  tone?: 'in' | 'out' | 'neutral';
};

export function BarChart({ data }: { data: BarDatum[] }) {
  if (data.length === 0) return null;

  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);

  return (
    <div className="chart-bar">
      {data.map((datum) => {
        const percent = (Math.abs(datum.value) / max) * 100;

        return (
          <div key={datum.label} className="chart-bar__row">
            <span className="chart-bar__label">{datum.label}</span>
            <span className="chart-bar__value">
              {datum.displayValue}
            </span>

            <div className="chart-bar__track">
              <div
                className={
                  'chart-bar__fill' +
                  (datum.tone === 'in'
                    ? ' chart-bar__fill--in'
                    : datum.tone === 'out'
                      ? ' chart-bar__fill--out'
                      : ' chart-bar__fill--neutral')
                }
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}