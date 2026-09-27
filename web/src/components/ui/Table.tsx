import type { ReactNode } from 'react';
import './Table.css';

export function Table({
  columns,
  children,
  caption,
}: {
  columns: Array<{
    key: string;
    label: string;
    align?: 'left' | 'right' | 'center';
    width?: string;
  }>;
  children: ReactNode;
  caption?: string;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`table__th table__th--${col.align ?? 'left'}`}
                style={col.width ? { width: col.width } : undefined}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function TableRow({
  onClick,
  attention,
  className,
  children,
}: {
  onClick?: () => void;
  attention?: 'warning' | 'danger' | 'success' | null;
  className?: string;
  children: ReactNode;
}) {
  const classes = [
    'table__row',
    onClick ? 'table__row--clickable' : '',
    attention ? `table__row--${attention}` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <tr
      className={classes}
      onClick={onClick}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      role={onClick ? 'button' : undefined}
    >
      {children}
    </tr>
  );
}

export function TableCell({
  align = 'left',
  numeric = false,
  muted = false,
  className,
  children,
}: {
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  muted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const classes = [
    'table__td',
    `table__td--${align}`,
    numeric ? 'table__td--numeric' : '',
    muted ? 'table__td--muted' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return <td className={classes}>{children}</td>;
}

export function TableEmpty({
  colSpan,
  children,
}: {
  colSpan: number;
  children: ReactNode;
}) {
  return (
    <tr>
      <td className="table__empty" colSpan={colSpan}>
        {children}
      </td>
    </tr>
  );
}