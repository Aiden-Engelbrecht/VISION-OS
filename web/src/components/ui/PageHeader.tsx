import type { ReactNode } from 'react';
import './PageHeader.css';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header__main">
        <h1 className="page-header__title">{title}</h1>
        {description && (
          <p className="page-header__description">{description}</p>
        )}
      </div>

      {actions && (
        <div className="page-header__actions">{actions}</div>
      )}
    </header>
  );
}
