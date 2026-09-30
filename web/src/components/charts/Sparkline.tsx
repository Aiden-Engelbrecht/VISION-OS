import './charts.css';

export function Sparkline({
  values,
  width = 100,
  height = 32,
  color = 'var(--accent)',
  ariaLabel,
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
  ariaLabel?: string;
}) {
  if (values.length === 0) {
    return (
      <svg
        className="chart-sparkline"
        viewBox={`0 0 ${width} ${height}`}
      />
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const stepX =
    values.length > 1 ? width / (values.length - 1) : 0;

  const points = values.map((v, i) => {
    const x = i * stepX;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return [x, y] as const;
  });

  const linePath = points
    .map(
      ([x, y], i) =>
        `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`,
    )
    .join(' ');

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      className="chart-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{ color }}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={!ariaLabel}
    >
      <path d={areaPath} className="chart-sparkline__area" />
      <path d={linePath} className="chart-sparkline__line" />
    </svg>
  );
}