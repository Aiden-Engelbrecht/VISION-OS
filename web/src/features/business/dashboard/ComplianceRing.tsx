import { Link } from 'react-router-dom';
import { Donut } from '../../../components/charts';
import './ComplianceRing.css';

export function ComplianceRing({
  score,
  stats,
  footerTo,
  footerLabel,
}: {
  score: number;
  stats: Array<{
    label: string;
    value: string | number;
    tone?: 'danger' | 'success' | 'warning';
  }>;
  footerTo?: string;
  footerLabel?: string;
}) {
  return (
    <section className="ring-card">
      <header className="ring-card__header">
        <h2 className="ring-card__title">Compliance health</h2>
      </header>

      <div className="ring-card__body">
        <Donut value={score} size={120} thickness={10} />

        <div className="ring-card__stats">
          {stats.map((stat) => {
            const valueClass = stat.tone
              ? ` ring-card__stat-value--${stat.tone}`
              : '';

            return (
              <div key={stat.label} className="ring-card__stat">
                <span className="ring-card__stat-label">
                  {stat.label}
                </span>
                <span
                  className={`ring-card__stat-value${valueClass}`}
                >
                  {stat.value}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {footerTo && footerLabel && (
        <footer className="ring-card__footer">
          <Link
            to={footerTo}
            className="ring-card__footer-link"
          >
            {footerLabel} →
          </Link>
        </footer>
      )}
    </section>
  );
}