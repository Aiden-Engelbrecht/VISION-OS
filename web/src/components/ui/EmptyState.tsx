import type { ReactNode } from 'react';
import './EmptyState.css';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <svg
        className="empty-state__mark"
        viewBox="0 0 40 40"
        width="40"
        height="40"
        aria-hidden="true"
        fill="none"
      >
        <circle cx="10" cy="20" r="2.4" fill="currentColor" opacity="0.35" />
        <circle cx="30" cy="14" r="2.4" fill="currentColor" opacity="0.5" />
        <circle cx="30" cy="26" r="2.4" fill="currentColor" opacity="0.5" />
        <line
          x1="12"
          y1="19.2"
          x2="28"
          y2="15"
          stroke="currentColor"
          strokeWidth="0.8"
          opacity="0.25"
        />
        <line
          x1="12"
          y1="20.8"
          x2="28"
          y2="25"
          stroke="currentColor"
          strokeWidth="0.8"
          opacity="0.25"
        />
      </svg>

      <h3 className="empty-state__title">{title}</h3>
      {description && (
        <p className="empty-state__description">{description}</p>
      )}
      {action && (
        <div className="empty-state__action">{action}</div>
      )}
    </div>
  );
}