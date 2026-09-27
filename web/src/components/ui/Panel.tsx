import type { ReactNode } from 'react';
import './Panel.css';

export function Panel({
  title,
  subtitle,
  actions,
  footer,
  tight = false,
  bordered = true,
  className,
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  tight?: boolean;
  bordered?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const classes = [
    'panel',
    bordered ? 'panel--bordered' : 'panel--flush',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={classes}>
      {(title || actions) && (
        <header className="panel__header">
          <div className="panel__heading">
            {title && <h2 className="panel__title">{title}</h2>}
            {subtitle && (
              <p className="panel__subtitle">{subtitle}</p>
            )}
          </div>
          {actions && (
            <div className="panel__actions">{actions}</div>
          )}
        </header>
      )}

      <div
        className={
          tight ? 'panel__body panel__body--tight' : 'panel__body'
        }
      >
        {children}
      </div>

      {footer && (
        <footer className="panel__footer">{footer}</footer>
      )}
    </section>
  );
}