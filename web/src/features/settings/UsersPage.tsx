import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  Button,
} from '../../components/ui/Button';

import {
  Drawer,
} from '../../components/ui/Drawer';

import {
  EmptyState,
} from '../../components/ui/EmptyState';

import {
  Field,
} from '../../components/ui/Field';

import {
  Input,
} from '../../components/ui/Input';

import {
  Select,
} from '../../components/ui/Select';

import {
  SkeletonTable,
} from '../../components/ui/Skeleton';

import {
  StatusDot,
} from '../../components/ui/StatusDot';

import {
  Table,
  TableCell,
  TableRow,
} from '../../components/ui/Table';

import {
  ApiError,
  getBusinessContext,
} from '../../lib/businessApi';

import {
  createBusinessInvitation,
  getBusinessInvitations,
  revokeBusinessInvitation,
} from '../../lib/invitationsApi';

import type {
  BusinessInvitation,
} from '../../lib/invitationsApi';

import {
  getBusinessMembers,
} from '../../lib/membersApi';

import type {
  BusinessBranch,
  MembersResponse,
} from '../../lib/membersApi';

import './settings.css';

type UsersPageProps = {
  businessId: number;
  businessName: string;
  branches?: BusinessBranch[];
};

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      members:
        MembersResponse;
      invitations:
        BusinessInvitation[];
      canInviteManagers:
        boolean;
    }
  | {
      kind: 'error';
      status: number;
      message: string;
    };

const userColumns = [
  {
    key: 'name',
    label: 'Name',
    width: '26%',
  },
  {
    key: 'email',
    label:
      'Email address',
    width: '24%',
  },
  {
    key: 'role',
    label: 'Role',
    width: '18%',
  },
  {
    key: 'branches',
    label: 'Branches',
    width: '18%',
  },
  {
    key: 'status',
    label: 'Status',
    width: '14%',
  },
];

function initials(
  firstName: string,
  lastName: string,
): string {
  const first =
    firstName
      .trim()
      .charAt(0);

  const last =
    lastName
      .trim()
      .charAt(0);

  return (
    `${first}${last}`
      .toUpperCase() ||
    'U'
  );
}

function formatDate(
  value: string,
): string {
  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime(),
    )
  ) {
    return 'Unknown date';
  }

  return new Intl
    .DateTimeFormat(
      'en-ZA',
      {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      },
    )
    .format(date);
}

function getErrorMessage(
  error: unknown,
): {
  status: number;
  message: string;
} {
  if (
    error instanceof
    ApiError
  ) {
    return {
      status:
        error.status,
      message:
        error.message,
    };
  }

  return {
    status: 0,
    message:
      error instanceof Error
        ? error.message
        : 'Could not load the user directory.',
  };
}

function roleLabel(
  roles: string[],
): string {
  if (
    roles.length === 0
  ) {
    return 'No role assigned';
  }

  return roles.join(', ');
}

function branchLabel(
  branches:
    BusinessBranch[],
): string {
  if (
    branches.length === 0
  ) {
    return 'All business branches';
  }

  if (
    branches.length === 1
  ) {
    return branches[0]
      .branch_name;
  }

  return `${branches.length} branches`;
}

function invitationSource(
  invitation:
    BusinessInvitation,
): string {
  return invitation
    .employee_id === null
    ? 'Manager access'
    : 'Employee onboarding';
}

export default function UsersPage({
  businessId,
  businessName,
  branches = [],
}: UsersPageProps) {
  const [
    limit,
    setLimit,
  ] =
    useState(10);

  const [
    offset,
    setOffset,
  ] =
    useState(0);

  const [
    roleFilter,
    setRoleFilter,
  ] =
    useState<
      string | null
    >(null);

  const [
    revision,
    setRevision,
  ] =
    useState(0);

  const [
    state,
    setState,
  ] =
    useState<LoadState>({
      kind: 'loading',
    });

  const [
    inviteOpen,
    setInviteOpen,
  ] =
    useState(false);

  const [
    inviteEmail,
    setInviteEmail,
  ] =
    useState('');

  const [
    selectedBranchIds,
    setSelectedBranchIds,
  ] =
    useState<number[]>(
      [],
    );

  const [
    inviteError,
    setInviteError,
  ] =
    useState('');

  const [
    inviteSubmitting,
    setInviteSubmitting,
  ] =
    useState(false);

  const [
    actionError,
    setActionError,
  ] =
    useState('');

  const [
    notice,
    setNotice,
  ] =
    useState('');

  useEffect(() => {
    const controller =
      new AbortController();

    setState({
      kind: 'loading',
    });

    Promise.all([
      getBusinessMembers({
        limit,
        offset,
        role:
          roleFilter ??
          undefined,
        signal:
          controller.signal,
      }),
      getBusinessInvitations(
        controller.signal,
      ),
      getBusinessContext(),
    ])
      .then(
        ([
          members,
          invitationResult,
          context,
        ]) => {
          if (
            controller
              .signal
              .aborted
          ) {
            return;
          }

          if (
            members
              .business_id !==
            businessId
          ) {
            throw new ApiError(
              403,
              'The response does not match your current workspace.',
            );
          }

          const isOwner =
            !context
              .onboarding_required &&
            context.roles
              .includes(
                'Business Owner',
              );

          const canInviteManagers =
            !context
              .onboarding_required &&
            isOwner &&
            context.permissions
              .includes(
                'users.invite',
              );

          setState({
            kind: 'ready',
            members,
            invitations:
              invitationResult
                .invitations,
            canInviteManagers,
          });
        },
      )
      .catch(
        (
          error: unknown,
        ) => {
          if (
            controller
              .signal
              .aborted
          ) {
            return;
          }

          const result =
            getErrorMessage(
              error,
            );

          setState({
            kind: 'error',
            status:
              result.status,
            message:
              result.message,
          });
        },
      );

    return () => {
      controller.abort();
    };
  }, [
    businessId,
    limit,
    offset,
    revision,
    roleFilter,
  ]);

  const roleCounts =
    useMemo(() => {
      if (
        state.kind !==
        'ready'
      ) {
        return [];
      }

      return state.members
        .role_counts;
    }, [state]);

  const pendingInvitations =
    useMemo(() => {
      if (
        state.kind !==
        'ready'
      ) {
        return [];
      }

      return state
        .invitations
        .filter(
          (
            invitation,
          ) =>
            invitation
              .status ===
            'pending',
        );
    }, [state]);

  function refresh() {
    setOffset(0);
    setActionError('');
    setRevision(
      (current) =>
        current + 1,
    );
  }

  function selectRoleFilter(
    role:
      | string
      | null,
  ) {
    setRoleFilter(role);
    setOffset(0);
    setActionError('');
  }

  function openInviteDrawer() {
    if (
      state.kind !==
        'ready' ||
      !state.canInviteManagers
    ) {
      return;
    }

    setInviteEmail('');
    setSelectedBranchIds(
      [],
    );
    setInviteError('');
    setInviteOpen(true);
  }

  function closeInviteDrawer() {
    if (
      !inviteSubmitting
    ) {
      setInviteOpen(
        false,
      );
    }
  }

  function toggleBranch(
    branchId: number,
  ) {
    setSelectedBranchIds(
      (current) =>
        current.includes(
          branchId,
        )
          ? current.filter(
              (id) =>
                id !==
                branchId,
            )
          : [
              ...current,
              branchId,
            ],
    );
  }

  async function submitInvitation(
    event:
      React.FormEvent<
        HTMLFormElement
      >,
  ) {
    event.preventDefault();

    const normalizedEmail =
      inviteEmail
        .trim()
        .toLowerCase();

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        normalizedEmail,
      )
    ) {
      setInviteError(
        'Provide a valid email address.',
      );

      return;
    }

    if (
      state.kind !==
        'ready' ||
      !state
        .canInviteManagers
    ) {
      setInviteError(
        'Only Business Owners may invite Managers from Settings.',
      );

      return;
    }

    setInviteSubmitting(
      true,
    );

    setInviteError('');
    setActionError('');
    setNotice('');

    try {
      await createBusinessInvitation({
        email:
          normalizedEmail,
        role_name:
          'Manager',
        branch_ids:
          selectedBranchIds,
      });

      setInviteOpen(
        false,
      );

      setNotice(
        `Manager invitation sent to ${normalizedEmail}. It expires in seven days.`,
      );

      refresh();
    } catch (error) {
      setInviteError(
        getErrorMessage(
          error,
        ).message,
      );
    } finally {
      setInviteSubmitting(
        false,
      );
    }
  }

  async function revokeInvitation(
    invitation:
      BusinessInvitation,
  ) {
    const confirmed =
      window.confirm(
        `Revoke the invitation sent to ${invitation.email}?`,
      );

    if (!confirmed) {
      return;
    }

    setActionError('');
    setNotice('');

    try {
      await revokeBusinessInvitation(
        invitation
          .invitation_id,
      );

      setNotice(
        `Invitation for ${invitation.email} was revoked.`,
      );

      refresh();
    } catch (error) {
      setActionError(
        getErrorMessage(
          error,
        ).message,
      );
    }
  }

  const canInviteManagers =
    state.kind ===
      'ready' &&
    state.canInviteManagers;

  return (
    <section
      className="settings-page"
      aria-label="Business users"
    >
      <header className="settings-page__header">
        <div>
          <span className="settings-page__eyebrow">
            Settings
          </span>

          <h1>Users</h1>

          <p>
            Manage people
            with access to{' '}
            <strong>
              {businessName}
            </strong>
            .
          </p>
        </div>

        <div className="settings-users__header-actions">
          <Button
            variant="secondary"
            size="sm"
            onClick={
              refresh
            }
          >
            Refresh
          </Button>

          {canInviteManagers ? (
            <Button
              variant="primary"
              size="sm"
              onClick={
                openInviteDrawer
              }
            >
              Invite manager
            </Button>
          ) : null}
        </div>
      </header>

      {notice ? (
        <p
          className="settings-users__notice"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      {actionError ? (
        <p
          className="settings-users__error"
          role="alert"
        >
          {actionError}
        </p>
      ) : null}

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
              Active and
              inactive accounts
              linked to this
              business.
            </p>
          </div>

          <div className="settings-users__toolbar-actions">
            <div className="settings-users__role-select">
              <label htmlFor="settings-users-role-filter">
                Role
              </label>

              <Select
                id="settings-users-role-filter"
                value={
                  roleFilter ??
                  ''
                }
                aria-label="Filter users by role"
                onChange={(
                  event,
                ) =>
                  selectRoleFilter(
                    event.target
                      .value ||
                      null,
                  )
                }
              >
                <option value="">
                  All roles
                </option>

                {roleCounts.map(
                  (
                    roleCount,
                  ) => (
                    <option
                      key={
                        roleCount
                          .role_name
                      }
                      value={
                        roleCount
                          .role_name
                      }
                    >
                      {
                        roleCount
                          .role_name
                      }{' '}
                      (
                      {
                        roleCount.count
                      }
                      )
                    </option>
                  ),
                )}
              </Select>
            </div>

            <div className="settings-users__page-size">
              <label htmlFor="settings-users-page-size">
                Rows
              </label>

              <Select
                id="settings-users-page-size"
                value={limit}
                aria-label="Users per page"
                onChange={(
                  event,
                ) => {
                  setLimit(
                    Number(
                      event.target
                        .value,
                    ),
                  );

                  setOffset(0);
                }}
              >
                <option value={10}>
                  10 per page
                </option>

                <option value={25}>
                  25 per page
                </option>

                <option value={50}>
                  50 per page
                </option>
              </Select>
            </div>
          </div>
        </div>

        {state.kind ===
        'loading' ? (
          <div
            className="settings-users__loading"
            role="status"
            aria-label="Loading business users"
          >
            <SkeletonTable
              rows={Math.min(
                limit,
                5,
              )}
              columns={5}
            />

            <span className="settings-users__loading-text">
              Loading users…
            </span>
          </div>
        ) : null}

        {state.kind ===
        'error' ? (
          <div className="settings-users__state">
            <EmptyState
              title={
                state.status ===
                403
                  ? 'Access unavailable'
                  : state.status ===
                      401
                    ? 'Please sign in again'
                    : 'Could not load users'
              }
              description={
                state.message
              }
              action={
                state.status ===
                401 ? undefined : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={
                      refresh
                    }
                  >
                    Try again
                  </Button>
                )
              }
            />
          </div>
        ) : null}

        {state.kind ===
          'ready' &&
        state.members.members
          .length === 0 ? (
          <>
            <div className="settings-users__state">
              <EmptyState
                title={
                  roleFilter
                    ? `No ${roleFilter} users`
                    : 'No business users'
                }
                description={
                  roleFilter
                    ? 'Try another role or return to all users.'
                    : 'Add employees from Employees or invite the first Manager.'
                }
                action={
                  roleFilter ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        selectRoleFilter(
                          null,
                        )
                      }
                    >
                      Show all
                      users
                    </Button>
                  ) : canInviteManagers ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={
                        openInviteDrawer
                      }
                    >
                      Invite
                      manager
                    </Button>
                  ) : undefined
                }
              />
            </div>

            <div className="settings-users__pagination">
              <span>
                0 of{' '}
                {
                  state.members
                    .pagination
                    .total
                }{' '}
                users
              </span>
            </div>
          </>
        ) : null}

        {state.kind ===
          'ready' &&
        state.members.members
          .length > 0 ? (
          <>
            <div className="settings-users__table">
              <Table
                columns={
                  userColumns
                }
                caption="Users belonging to your business"
              >
                {state.members.members.map(
                  (member) => {
                    const fullName =
                      `${member.first_name} ${member.last_name}`.trim();

                    return (
                      <TableRow
                        key={
                          member.user_id
                        }
                      >
                        <TableCell>
                          <div className="settings-users__identity">
                            <span
                              className="settings-users__avatar"
                              aria-hidden="true"
                            >
                              {initials(
                                member
                                  .first_name,
                                member
                                  .last_name,
                              )}
                            </span>

                            <div className="settings-users__identity-text">
                              <strong>
                                {fullName ||
                                  'Unnamed user'}
                              </strong>

                              <span>
                                User #
                                {
                                  member
                                    .user_id
                                }
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell
                          muted
                        >
                          <a
                            className="settings-users__email"
                            href={`mailto:${member.email}`}
                          >
                            {
                              member.email
                            }
                          </a>
                        </TableCell>

                        <TableCell>
                          <span className="settings-users__value">
                            {roleLabel(
                              member.roles,
                            )}
                          </span>
                        </TableCell>

                        <TableCell>
                          <span
                            className="settings-users__value"
                            title={member.branches
                              .map(
                                (
                                  branch,
                                ) =>
                                  branch.branch_name,
                              )
                              .join(
                                ', ',
                              )}
                          >
                            {branchLabel(
                              member.branches,
                            )}
                          </span>
                        </TableCell>

                        <TableCell>
                          <StatusDot
                            tone={
                              member
                                .is_active
                                ? 'success'
                                : 'neutral'
                            }
                          >
                            {member
                              .is_active
                              ? 'Active'
                              : 'Inactive'}
                          </StatusDot>
                        </TableCell>
                      </TableRow>
                    );
                  },
                )}
              </Table>
            </div>

            <div className="settings-users__pagination">
              <span aria-live="polite">
                {state.members
                  .pagination
                  .offset + 1}
                –
                {state.members
                  .pagination
                  .offset +
                  state.members
                    .members
                    .length}{' '}
                of{' '}
                {
                  state.members
                    .pagination
                    .total
                }{' '}
                {state.members
                  .pagination
                  .total === 1
                  ? 'user'
                  : 'users'}
              </span>

              <div className="settings-users__pagination-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={
                    offset === 0
                  }
                  onClick={() =>
                    setOffset(
                      Math.max(
                        0,
                        offset -
                          limit,
                      ),
                    )
                  }
                >
                  Previous
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={
                    offset +
                      limit >=
                    state.members
                      .pagination
                      .total
                  }
                  onClick={() =>
                    setOffset(
                      offset +
                        limit,
                    )
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </section>

      {state.kind ===
      'ready' ? (
        <section
          className="settings-invitations"
          aria-labelledby="settings-invitations-title"
        >
          <div className="settings-invitations__header">
            <div>
              <h2 id="settings-invitations-title">
                Pending
                invitations
              </h2>

              <p>
                Manager and
                employee
                invitations expire
                after seven days.
              </p>
            </div>
          </div>

          {pendingInvitations
            .length === 0 ? (
            <p className="settings-invitations__empty">
              No pending
              invitations.
            </p>
          ) : (
            <ul className="settings-invitations__list">
              {pendingInvitations.map(
                (
                  invitation,
                ) => {
                  const invitedBy =
                    `${invitation.invited_by.first_name} ${invitation.invited_by.last_name}`.trim();

                  return (
                    <li
                      key={
                        invitation
                          .invitation_id
                      }
                      className="settings-invitations__item"
                    >
                      <div>
                        <strong>
                          {
                            invitation.email
                          }
                        </strong>

                        <p>
                          {
                            invitation.role_name
                          }{' '}
                          ·{' '}
                          {invitationSource(
                            invitation,
                          )}{' '}
                          · Sent by{' '}
                          {invitedBy ||
                            'Unknown user'}{' '}
                          · Expires{' '}
                          {formatDate(
                            invitation.expires_at,
                          )}
                        </p>

                        {invitation
                          .branches
                          .length >
                        0 ? (
                          <span className="settings-invitations__branches">
                            {invitation.branches
                              .map(
                                (
                                  branch,
                                ) =>
                                  branch.branch_name,
                              )
                              .join(
                                ', ',
                              )}
                          </span>
                        ) : (
                          <span className="settings-invitations__branches">
                            All business
                            branches
                          </span>
                        )}
                      </div>

                      {canInviteManagers ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void revokeInvitation(
                              invitation,
                            )
                          }
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </li>
                  );
                },
              )}
            </ul>
          )}
        </section>
      ) : null}

      <p className="settings-page__footnote">
        Business Owners can
        invite Managers from
        Settings. Managers and
        Operations Staff are
        added through Employees
        so every account is
        connected to an employee
        profile.
      </p>

      <Drawer
        open={inviteOpen}
        title="Invite manager"
        subtitle="They will receive an email to create their VISION-OS account and join this business."
        locked={
          inviteSubmitting
        }
        onClose={
          closeInviteDrawer
        }
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={
                inviteSubmitting
              }
              onClick={
                closeInviteDrawer
              }
            >
              Cancel
            </Button>

            <Button
              form="invite-user-form"
              type="submit"
              variant="primary"
              size="sm"
              loading={
                inviteSubmitting
              }
            >
              Send invitation
            </Button>
          </>
        }
      >
        <form
          id="invite-user-form"
          className="settings-invite-form"
          onSubmit={(
            event,
          ) =>
            void submitInvitation(
              event,
            )
          }
        >
          {inviteError ? (
            <p
              className="settings-invite-form__error"
              role="alert"
            >
              {inviteError}
            </p>
          ) : null}

          <Field
            label="Email address"
            htmlFor="invite-user-email"
            hint="The invitation is tied to this exact email address."
          >
            <Input
              id="invite-user-email"
              type="email"
              autoComplete="email"
              value={
                inviteEmail
              }
              disabled={
                inviteSubmitting
              }
              onChange={(
                event,
              ) =>
                setInviteEmail(
                  event.target
                    .value,
                )
              }
              placeholder="manager@company.co.za"
              required
            />
          </Field>

          <Field
            label="Role"
            htmlFor="invite-user-role"
            hint="Operations Staff must be added from Employees."
          >
            <Select
              id="invite-user-role"
              value="Manager"
              disabled
              aria-label="Invitation role"
            >
              <option value="Manager">
                Manager
              </option>
            </Select>
          </Field>

          {branches.length >
          0 ? (
            <fieldset className="settings-invite-form__branches">
              <legend>
                Branch access
              </legend>

              <p>
                Leave every
                branch unselected
                to give access
                across the
                business.
              </p>

              <div className="settings-invite-form__branch-list">
                {branches.map(
                  (
                    branch,
                  ) => {
                    const isSelected =
                      selectedBranchIds.includes(
                        branch.branch_id,
                      );

                    return (
                      <label
                        key={
                          branch.branch_id
                        }
                        className="settings-invite-form__branch"
                      >
                        <input
                          type="checkbox"
                          checked={
                            isSelected
                          }
                          disabled={
                            inviteSubmitting
                          }
                          onChange={() =>
                            toggleBranch(
                              branch.branch_id,
                            )
                          }
                        />

                        <span>
                          {
                            branch.branch_name
                          }
                        </span>
                      </label>
                    );
                  },
                )}
              </div>
            </fieldset>
          ) : (
            <p className="settings-invite-form__hint">
              This Manager will
              have access across
              the business.
              Branch-specific
              access can be set
              later from
              Organisation
              settings.
            </p>
          )}
        </form>
      </Drawer>
    </section>
  );
}