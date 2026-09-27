import './Skeleton.css';

export function Skeleton({
  width = '100%',
  height = 14,
  radius = 4,
}: {
  width?: string | number;
  height?: string | number;
  radius?: number;
}) {
  return (
    <span
      className="skeleton"
      style={{
        width: typeof width === 'number' ? `${width}px` : width,
        height: typeof height === 'number' ? `${height}px` : height,
        borderRadius: `${radius}px`,
      }}
      aria-hidden="true"
    />
  );
}

export function SkeletonTable({
  rows = 5,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="skeleton-table">
      {Array.from({ length: rows }, (_, r) => (
        <div className="skeleton-table__row" key={r}>
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton
              key={c}
              width={c === 0 ? '60%' : '40%'}
              height={12}
            />
          ))}
        </div>
      ))}
    </div>
  );
}