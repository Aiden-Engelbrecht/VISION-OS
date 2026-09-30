import './StatusBanner.css';

export type StatusBannerProps = {
  firstName: string;
  statusLine: string;
  attentionCount: number;
  pulseLine: string;
};

export function StatusBanner({
  firstName,
  statusLine,
  attentionCount,
  pulseLine,
}: StatusBannerProps) {
  const tone =
    attentionCount === 0
      ? 'positive'
      : attentionCount <= 2
        ? 'attention'
        : 'danger';

  const statusLabel =
    attentionCount === 0
      ? 'Healthy'
      : attentionCount <= 2
        ? 'Attention Required'
        : 'Needs Attention';

  return (
    <section className="status-banner">
      <div className="status-banner__main">
        <div className="status-banner__mark" aria-hidden="true">
          <svg viewBox="0 0 40 12" width="60" height="18">
            <polyline
              points="0,6 8,6 12,2 16,10 20,6 40,6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <p className="status-banner__eyebrow">THE NERVE</p>

        <h2 className="status-banner__greeting">
          Good day, {firstName}.
        </h2>

        <p className="status-banner__subtitle">{statusLine}</p>
      </div>

      <aside className="status-banner__aside">
        <div className="status-banner__cell">
          <span className="status-banner__cell-label">
            Business Status
          </span>
          <span
            className={`status-banner__cell-value status-banner__cell-value--${tone}`}
          >
            {statusLabel}
          </span>
        </div>

        <div className="status-banner__cell">
          <span className="status-banner__cell-label">Pulse</span>
          <span className="status-banner__cell-value">
            {pulseLine}
          </span>
        </div>
      </aside>
    </section>
  );
}