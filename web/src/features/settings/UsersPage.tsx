import {
  useEffect,
  useState,
} from 'react';

import { ApiError } from '../../lib/businessApi';

import {
  getBusinessMembers,
  type MembersResponse,
} from '../../lib/membersApi';

import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Select';
import { SkeletonTable } from '../../components/ui/Skeleton';
import { StatusDot } from '../../components/ui/StatusDot';

import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';

import './settings.css';

type UsersPageProps = {
  businessId: number;
  businessName: string;
};

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      data: MembersResponse;
    }
  | {
      kind: 'error';
      status: number;
      message: string;
    };

type UsersResultsProps = {
  businessId: number;
  limit: number;
  offset: number;
  onPageChange: (offset: number) => void;
  onRetry: () => void;
};

const userColumns = [
  {
    key: 'name',
    label: 'Name',
    width: '34%',
  },
  {
    key: 'email',
    label: 'Email address',
    width: '46%',
  },
  {
    key: 'status',
    label: 'Status',
    width: '20%',
  },
];

function initials(
  firstName: string,
  lastName: string,
): string {
  const first = firstName.trim().charAt(0);
  const last = lastName.trim().charAt(0);

  return `${first}${last}`.toUpperCase() || 'U';
}

function UsersResults({
  businessId,
  limit,
  offset,
  onPageChange,
  onRetry,
}: UsersResultsProps) {
  const [state, setState] =
    useState<LoadState>({
      kind: 'loading',
    });

  useEffect(() => {
    const controller = new AbortController();

    getBusinessMembers(
      limit,
      offset,
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }

        if (data.business_id !== businessId) {
          throw new ApiError(
            403,
            'The response does not match your current workspace.',
          );
        }

        setState({
          kind: 'ready',
          data,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        setState({
          kind: 'error',
          status:
            error instanceof ApiError
              ? error.status
              : 0,
          message:
            error instanceof Error
              ? error.message
              : 'Could not load users.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [businessId, limit, offset]);

  if (state.kind === 'loading') {
    return (
      <div
        className="settings-users__loading"
        role="status"
        aria-label="Loading business users"
      >
        <SkeletonTable
          rows={Math.min(limit, 5)}
          columns={3}
        />

        <span className="settings-users__loading-text">
          Loading users…
        </span>
      </div>
    );
  }

  if (state.kind === 'error') {
    const title =
      state.status === 403
        ? 'Access unavailable'
        : state.status === 401
          ? 'Please sign in again'
          : 'Could not load users';

    return (
      <div className="settings-users__state">
        <EmptyState
          title={title}
          description={state.message}
          action={
            state.status === 401 ? undefined : (
              <Button
                variant="secondary"
                size="sm"
                onClick={onRetry}
              >
                Try again
              </Button>
            )
          }
        />

        {state.status === 401 ? (
          <p
            className="settings-users__error"
            role="alert"
          >
            Sign out and sign in again to restore
            your session.
          </p>
        ) : null}
      </div>
    );
  }

  const { members, pagination } = state.data;

  const first =
    members.length > 0
      ? pagination.offset + 1
      : 0;

  const last =
    members.length > 0
      ? pagination.offset + members.length
      : 0;

  if (members.length === 0) {
    return (
      <>
        <div className="settings-users__state">
          <EmptyState
            title={
              offset > 0
                ? 'No users on this page'
                : 'No business users'
            }
            description={
              offset > 0
                ? 'Return to the first page to reload the user directory.'
                : 'There are no user accounts to display.'
            }
            action={
              offset > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onPageChange(0)}
                >
                  Return to first page
                </Button>
              ) : undefined
            }
          />
        </div>

        <div className="settings-users__pagination">
          <span>0 of {pagination.total} users</span>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="settings-users__table">
        <Table
          columns={userColumns}
          caption="Users belonging to your business"
        >
          {members.map((member) => {
            const fullName =
              `${member.first_name} ${member.last_name}`.trim();

            return (
              <TableRow key={member.user_id}>
                <TableCell>
                  <div className="settings-users__identity">
                    <span
                      className="settings-users__avatar"
                      aria-hidden="true"
                    >
                      {initials(
                        member.first_name,
                        member.last_name,
                      )}
                    </span>

                    <div className="settings-users__identity-text">
                      <strong>
                        {fullName || 'Unnamed user'}
                      </strong>

                      <span>
                        User #{member.user_id}
                      </span>
                    </div>
                  </div>
                </TableCell>

                <TableCell muted>
                  <a
                    className="settings-users__email"
                    href={`mailto:${member.email}`}
                  >
                    {member.email}
                  </a>
                </TableCell>

                <TableCell>
                  <StatusDot
                    tone={
                      member.is_active
                        ? 'success'
                        : 'neutral'
                    }
                  >
                    {member.is_active
                      ? 'Active'
                      : 'Inactive'}
                  </StatusDot>
                </TableCell>
              </TableRow>
            );
          })}
        </Table>
      </div>

      <div className="settings-users__pagination">
        <span aria-live="polite">
          {first}–{last} of {pagination.total}{' '}
          {pagination.total === 1
            ? 'user'
            : 'users'}
        </span>

        <div className="settings-users__pagination-actions">
          <Button
            variant="ghost"
            size="sm"
            disabled={offset === 0}
            onClick={() =>
              onPageChange(
                Math.max(0, offset - limit),
              )
            }
          >
            Previous
          </Button>

          <Button
            variant="ghost"
            size="sm"
            disabled={
              offset + limit >= pagination.total ||
              offset + limit > 1000000
            }
            onClick={() =>
              onPageChange(offset + limit)
            }
          >
            Next
          </Button>
        </div>
      </div>
    </>
  );
}

export default function UsersPage({
  businessId,
  businessName,
}: UsersPageProps) {
  const [limit, setLimit] = useState(10);
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  function refresh() {
    setOffset(0);
    setRevision((current) => current + 1);
  }

  return (
    <section
      className="settings-page"
      aria-label="Business user settings"
    >
      <header className="settings-page__header">
        <div>
          <span className="settings-page__eyebrow">
            Settings
          </span>

          <h1>Business users</h1>

          <p>
            View the people with access to{' '}
            <strong>{businessName}</strong>.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={refresh}
        >
          Refresh
        </Button>
      </header>

      <section
        className="settings-users"
        aria-labelledby="settings-users-title"
      >
        <div className="settings-users__toolbar">
          <div>
            <h2 id="settings-users-title">
              User directory
            </h2>

            <p>
              Active and inactive accounts associated
              with this business.
            </p>
          </div>

          <div className="settings-users__page-size">
            <label htmlFor="settings-users-page-size">
              Rows
            </label>

            <Select
              id="settings-users-page-size"
              value={limit}
              aria-label="Users per page"
              onChange={(event) => {
                setLimit(
                  Number(event.target.value),
                );
                setOffset(0);
              }}
            >
              <option value={10}>10 per page</option>
              <option value={25}>25 per page</option>
              <option value={50}>50 per page</option>
            </Select>
          </div>
        </div>

        <UsersResults
          key={`${businessId}:${limit}:${offset}:${revision}`}
          businessId={businessId}
          limit={limit}
          offset={offset}
          onPageChange={setOffset}
          onRetry={refresh}
        />
      </section>

      <p className="settings-page__footnote">
        User access is managed according to the roles
        and permissions assigned to each account.
      </p>
    </section>
  );
}