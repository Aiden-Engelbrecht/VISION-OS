import type { Pagination } from '../../lib/crmApi';

type QueryStatus = {
  loading: boolean;
  error: string;
  reload: () => void;
};

export function CrmQueryNotice({
  query,
}: {
  query: QueryStatus;
}) {
  if (query.loading) {
    return (
      <p className="crm-notice" role="status">
        Loading CRM…
      </p>
    );
  }

  if (!query.error) return null;

  return (
    <div className="crm-error" role="alert">
      <p>{query.error}</p>

      <button
        type="button"
        className="secondary"
        onClick={query.reload}
      >
        Try again
      </button>
    </div>
  );
}

export function CrmMutationNotice({
  error,
  blocked,
}: {
  error: string;
  blocked: boolean;
}) {
  if (!error) return null;

  return (
    <div className="crm-error" role="alert">
      <p>{error}</p>

      {blocked && (
        <p>
          Close and reload saved records before trying
          another change.
        </p>
      )}
    </div>
  );
}

export function CrmPagination({
  pagination,
  onOffset,
  onLimit,
}: {
  pagination: Pagination;
  onOffset: (offset: number) => void;
  onLimit: (limit: number) => void;
}) {
  const { total, offset, limit } = pagination;

  return (
    <div className="crm-pagination">
      <p className="muted" aria-live="polite">
        {total === 0
          ? 'No results'
          : offset >= total
            ? `No results on this page. ${total} total.`
            : `${offset + 1}–${Math.min(
                offset + limit,
                total,
              )} of ${total}`}
      </p>

      <label className="crm-inline-label">
        Per page

        <select
          value={limit}
          onChange={(event) => {
            onLimit(Number(event.target.value));
          }}
        >
          <option value={20}>20</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
      </label>

      <div className="crm-actions">
        <button
          type="button"
          className="secondary"
          disabled={offset === 0}
          onClick={() => {
            onOffset(Math.max(0, offset - limit));
          }}
        >
          Previous
        </button>

        <button
          type="button"
          className="secondary"
          disabled={offset + limit >= total}
          onClick={() => onOffset(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}