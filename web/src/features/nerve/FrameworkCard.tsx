import {
  StatusDot,
} from '../../components/ui/StatusDot';

import type {
  CatalogueEntry,
} from './useFrameworkCatalogue';

export function FrameworkCard({
  entry,
  selected,
  onSelect,
}: {
  entry: CatalogueEntry;
  selected: boolean;
  onSelect: () => void;
}) {
  const adopted =
    entry.already_adopted;

  /*
   * The catalogue requirement count is the reviewed source total.
   * Clamp the displayed completed count defensively so historical
   * inconsistent data can never produce more than 100%.
   *
   * The database migration prevents new custom requirements from
   * being added to adopted source frameworks.
   */
  const completedCount = Math.min(
    entry.compliant_count,
    entry.requirements_count,
  );

  const score =
    entry.requirements_count > 0
      ? Math.min(
          100,
          Math.round(
            (
              completedCount /
              entry.requirements_count
            ) * 100,
          ),
        )
      : 0;

  const typeLabel =
    entry.framework_type ===
    'statutory'
      ? 'Statutory'
      : entry.framework_type ===
          'governance_code'
        ? 'Governance code'
        : entry.framework_type ===
            'standard'
          ? 'Standard'
          : 'Voluntary';

  const statusTone =
    entry.review_status ===
    'verified'
      ? 'success'
      : entry.review_status ===
          'retired'
        ? 'neutral'
        : 'warning';

  const statusLabel =
    entry.review_status ===
    'verified'
      ? 'Verified'
      : entry.review_status ===
          'retired'
        ? 'Retired'
        : 'Draft';

  return (
    <button
      type="button"
      className={
        selected
          ? 'nerve-card is-selected'
          : 'nerve-card'
      }
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="nerve-card__top">
        <span className="kicker">
          {
            entry.authority.split(
              ' ',
            )[0]
          }
        </span>

        <StatusDot
          tone={statusTone}
        >
          {statusLabel}
        </StatusDot>
      </div>

      <h3 className="nerve-card__title">
        {entry.framework_name}
      </h3>

      <p className="nerve-card__description">
        {entry.description}
      </p>

      <div className="nerve-card__metric">
        <span className="nerve-card__score">
          {adopted
            ? `${score}%`
            : 'Not adopted'}
        </span>

        <span className="nerve-card__count">
          {adopted
            ? `${completedCount} of ${entry.requirements_count} met`
            : `${entry.requirements_count} requirements`}
        </span>
      </div>

      <div className="nerve-card__footer">
        <span className="nerve-card__type">
          {typeLabel}
        </span>

        {entry.effective_date ? (
          <span className="nerve-card__version">
            {entry.version_label}
          </span>
        ) : null}
      </div>
    </button>
  );
}