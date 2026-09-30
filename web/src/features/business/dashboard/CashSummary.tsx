import { Link } from 'react-router-dom';
import './CashSummary.css';

export type CashTone = 'neutral' | 'positive' | 'negative';

export type CashDelta = {
  direction: 'up' | 'down' | 'flat' | 'new';
  percent: number;
  /** Colour of the delta itself. Independent of the value colour. */
  sentiment: 'good' | 'bad' | 'neutral';
};

export type CashRow = {
  label: string;
  value: string;
  tone?: CashTone;
  delta?: CashDelta;
};

export function CashSummary({
  rows,
  periodLabel,
  footerTo,
  footerLabel,
}: {
  rows: CashRow[];
  periodLabel?: string;
  footerTo?: string;
  footerLabel?: string;
}) {
  return (
    <section className="cash-card">
      <header className="cash-card__header">
        <h2 className="cash-card__title">Cash position</h2>
        <span className="cash-card__hint">
          ZAR{periodLabel ? ` · ${periodLabel}` : ''}
        </span>
      </header>

      <div className="cash-card__grid">
        {rows.map((row) => {
          const toneClass = row.tone
            ? ` cash-card__value--${row.tone}`
            : '';

          return (
            <div key={row.label} className="cash-card__cell">
              <span className="cash-card__label">{row.label}</span>
              <span className={`cash-card__value${toneClass}`}>
                {row.value}
              </span>

              {row.delta && <DeltaBadge delta={row.delta} />}
            </div>
          );
        })}
      </div>

      {footerTo && footerLabel && (
        <footer className="cash-card__footer">
          <Link to={footerTo} className="cash-card__link">
            {footerLabel} →
          </Link>
        </footer>
      )}
    </section>
  );
}

function DeltaBadge({ delta }: { delta: CashDelta }) {
  if (delta.direction === 'new') {
    return (
      <span className="cash-card__delta cash-card__delta--neutral">
        No prior period to compare
      </span>
    );
  }

  if (delta.direction === 'flat') {
    return (
      <span className="cash-card__delta cash-card__delta--neutral">
        — No change vs last period
      </span>
    );
  }

  const arrow = delta.direction === 'up' ? '↑' : '↓';
  const tone =
    delta.sentiment === 'good'
      ? 'positive'
      : delta.sentiment === 'bad'
        ? 'negative'
        : 'neutral';

  return (
    <span className={`cash-card__delta cash-card__delta--${tone}`}>
      {arrow} {Math.abs(delta.percent)}% vs last period
    </span>
  );
}