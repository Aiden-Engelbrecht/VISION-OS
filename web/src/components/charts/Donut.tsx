import './charts.css';

export function Donut({
  value,
  size = 120,
  thickness = 10,
  label,
}: {
  value: number;
  size?: number;
  thickness?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));

  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const filled = (clamped / 100) * circumference;
  const center = size / 2;

  return (
    <svg
      className="chart-donut"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? `${clamped}% complete`}
    >
      <circle
        className="chart-donut__track"
        cx={center}
        cy={center}
        r={radius}
        strokeWidth={thickness}
      />

      <circle
        className="chart-donut__fill"
        cx={center}
        cy={center}
        r={radius}
        strokeWidth={thickness}
        strokeDasharray={circumference}
        strokeDashoffset={circumference - filled}
        transform={`rotate(-90 ${center} ${center})`}
      />

      <text
        className="chart-donut__value"
        x={center}
        y={center - 2}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={size * 0.24}
      >
        {clamped}%
      </text>

      {label && (
        <text
          className="chart-donut__label"
          x={center}
          y={center + size * 0.16}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={size * 0.1}
        >
          {label}
        </text>
      )}
    </svg>
  );
}