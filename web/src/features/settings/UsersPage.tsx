import { useEffect, useState } from 'react';
import { ApiError } from '../../lib/businessApi';
import { getBusinessMembers } from '../../lib/membersApi';
import type { MembersResponse } from '../../lib/membersApi';

type Props = {
  businessId: number;
  businessName: string;
};

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: MembersResponse }
  | { kind: 'error'; status: number; message: string };

type ResultsProps = {
  businessId: number;
  limit: number;
  offset: number;
  onPageChange: (offset: number) => void;
  onRetry: () => void;
};

function UsersResults({
  businessId,
  limit,
  offset,
  onPageChange,
  onRetry,
}: ResultsProps) {
  const [state, setState] = useState<LoadState>({
    kind: 'loading',
  });

  useEffect(() => {
    const controller = new AbortController();

    getBusinessMembers(limit, offset, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;

        if (data.business_id !== businessId) {
          throw new ApiError(
            403,
            'The response does not match your current workspace.',
          );
        }

        setState({ kind: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          status: error instanceof ApiError ? error.status : 0,
          message:
            error instanceof Error
              ? error.message
              : 'Could not load users.',
        });
      });

    return () => controller.abort();
  }, [businessId, limit, offset]);

  if (state.kind === 'loading') {
    return <p className="users-notice" role="status">Loading users…</p>;
  }

  if (state.kind === 'error') {
    return (
      <div className="users-notice">
        <h2>
          {state.status === 403
            ? 'Access unavailable'
            : state.status === 401
              ? 'Please sign in again'
              : 'Could not load users'}
        </h2>

        <p className="error" role="alert">{state.message}</p>

        {state.status === 401 ? (
          <p className="muted">
            Use Sign out above, then sign in again.
          </p>
        ) : (
          <button className="secondary" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    );
  }

  const { members, pagination } = state.data;
  const first = members.length ? offset + 1 : 0;
  const last = members.length ? offset + members.length : 0;

  return (
    <>
      {members.length === 0 ? (
        <div className="users-notice">
          <h2>No users on this page</h2>
          <p className="muted">
            {offset > 0
              ? 'Return to the first page to reload the list.'
              : 'There are no users to display.'}
          </p>

          {offset > 0 && (
            <button
              className="secondary"
              onClick={() => onPageChange(0)}
            >
              First page
            </button>
          )}
        </div>
      ) : (
        <div
          className="users-table-scroll"
          role="region"
          aria-label="Business users table"
          tabIndex={0}
        >
          <table className="users-table">
            <caption className="visually-hidden">
              Users belonging to your business
            </caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email address</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.user_id}>
                  <td>
                    <strong>
                      {member.first_name} {member.last_name}
                    </strong>
                  </td>
                  <td>{member.email}</td>
                  <td>
                    <span
                      className={
                        member.is_active
                          ? 'member-status active'
                          : 'member-status inactive'
                      }
                    >
                      {member.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="users-pagination">
        <p className="muted" aria-live="polite">
          {first}–{last} of {pagination.total} users
        </p>

        <div className="users-pagination-buttons">
          <button
            className="secondary"
            disabled={offset === 0}
            onClick={() => onPageChange(Math.max(0, offset - limit))}
          >
            Previous
          </button>

          <button
            className="secondary"
            disabled={
              offset + limit >= pagination.total ||
              offset + limit > 1000000
            }
            onClick={() => onPageChange(offset + limit)}
          >
            Next
          </button>
        </div>
      </div>
    </>
  );
}

export default function UsersPage({
  businessId,
  businessName,
}: Props) {
  const [limit, setLimit] = useState(10);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  function refresh() {
    setRevision((value) => value + 1);
  }

  return (
    <section className="users-page">
      <div className="users-heading">
        <div>
          <p className="eyebrow">SETTINGS / USERS</p>
          <h1>Business users</h1>
          <p className="muted">
            People with accounts in {businessName}.
          </p>
        </div>

        <button className="secondary" onClick={refresh}>
          Refresh list
        </button>
      </div>

      <div className="users-card">
        <div className="users-toolbar">
          <label htmlFor="users-page-size">Users per page</label>
          <select
            id="users-page-size"
            value={limit}
            onChange={(event) => {
              setLimit(Number(event.target.value));
              setOffset(0);
            }}
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </div>

        <UsersResults
          key={`${businessId}:${limit}:${offset}:${revision}`}
          businessId={businessId}
          limit={limit}
          offset={offset}
          onPageChange={setOffset}
          onRetry={refresh}
        />
      </div>
    </section>
  );
}