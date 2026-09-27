import './signet.css';

export function Signet({
  size = 28,
  animate = true,
  className,
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  const classes = [
    'signet',
    animate ? '' : 'signet--static',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      className={classes}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M 6 6 L 14 22 L 22 6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="signet__stroke"
      />

      <circle
        cx="14"
        cy="25.5"
        r="1"
        fill="currentColor"
        opacity="0.75"
      />
    </svg>
  );
}
