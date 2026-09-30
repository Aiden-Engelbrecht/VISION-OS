import { Link } from 'react-router-dom';
import './AttentionList.css';

export type AttentionItem = {
  id: string;
  to: string;
  primary: string;
  secondary: string;
  time?: string;
  tone?: 'warning' | 'danger' | 'info';
};

export function AttentionList({
  title,
  items,
  emptyMessage,
  footerTo,
  footerLabel,
}: {
  title: string;
  items: AttentionItem[];
  emptyMessage: string;
  footerTo?: string;
  footerLabel?: string;
}) {
  return (
    <section className="attention-card">
      <header className="attention-card__header">
        <h2 className="attention-card__title">{title}</h2>
        {items.length > 0 && (
          <span className="attention-card__count">{items.length}</span>
        )}
      </header>

      {items.length === 0 ? (
        <p className="attention-card__empty">{emptyMessage}</p>
      ) : (
        <ul className="attention-card__list">
          {items.map((item) => {
            const dotTone =
              item.tone === 'danger'
                ? ' attention-card__dot--danger'
                : item.tone === 'info'
                  ? ' attention-card__dot--info'
                  : '';

            return (
              <li key={item.id}>
                <Link to={item.to} className="attention-card__item">
                  <span
                    className={`attention-card__dot${dotTone}`}
                    aria-hidden="true"
                  />

                  <span className="attention-card__body">
                    <span className="attention-card__primary">
                      {item.primary}
                    </span>
                    <span className="attention-card__secondary">
                      {item.secondary}
                    </span>
                  </span>

                  {item.time && (
                    <span className="attention-card__time">
                      {item.time}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {footerTo && footerLabel && (
        <footer className="attention-card__footer">
          <Link
            to={footerTo}
            className="attention-card__footer-link"
          >
            {footerLabel} →
          </Link>
        </footer>
      )}
    </section>
  );
}