import { Link } from 'react-router-dom';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';

import {
  Button,
  Drawer,
  EmptyState,
  Field,
  Input,
  Panel,
  Skeleton,
  StatusDot,
} from '../../components/ui';

import {
  createBranch,
  getSettingsWorkspace,
  settingsErrorMessage,
  updateBranch,
  updateNotificationPreferences,
  type Branch,
  type CreateBranchInput,
  type NotificationPreferences,
  type SettingsWorkspace,
} from '../../lib/settingsApi';

import BusinessProfilePanel from './BusinessProfilePanel';
import UsersPage from './UsersPage';

import './settings.css';

type SettingsPageProps = {
  businessId: number;
  businessName: string;
};

type SettingsTab =
  | 'general'
  | 'organisation'
  | 'preferences'
  | 'users'
  | 'security';

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      workspace: SettingsWorkspace;
    }
  | {
      kind: 'error';
      message: string;
    };

type BranchForm = {
  branch_name: string;
  address: string;
  contact_number: string;
  email: string;
  is_active: boolean;
};

const tabs: Array<{
  id: SettingsTab;
  label: string;
}> = [
  {
    id: 'general',
    label: 'General',
  },
  {
    id: 'organisation',
    label: 'Organisation',
  },
  {
    id: 'preferences',
    label: 'Preferences',
  },
  {
    id: 'users',
    label: 'Users',
  },
  {
    id: 'security',
    label: 'Data & security',
  },
];

function toNullable(
  value: string,
): string | null {
  const cleaned = value.trim();

  return cleaned.length > 0
    ? cleaned
    : null;
}

function branchFormFrom(
  branch?: Branch,
): BranchForm {
  return {
    branch_name:
      branch?.branch_name ?? '',
    address:
      branch?.address ?? '',
    contact_number:
      branch?.contact_number ?? '',
    email:
      branch?.email ?? '',
    is_active:
      branch?.is_active ?? true,
  };
}

function LoadingSettings() {
  return (
    <section
      className="settings-workspace"
      aria-label="Loading settings"
    >
      <div className="settings-workspace__header">
        <div>
          <Skeleton
            width="72px"
            height="12px"
          />

          <Skeleton
            width="210px"
            height="34px"
          />

          <Skeleton
            width="460px"
            height="18px"
          />
        </div>
      </div>

      <Skeleton
        width="100%"
        height="48px"
      />

      <Panel>
        <div className="settings-workspace__loading">
          <Skeleton
            width="100%"
            height="22px"
          />

          <Skeleton
            width="100%"
            height="42px"
          />

          <Skeleton
            width="100%"
            height="42px"
          />

          <Skeleton
            width="100%"
            height="42px"
          />
        </div>
      </Panel>
    </section>
  );
}

function BranchDrawer({
  open,
  branch,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  branch: Branch | null;
  saving: boolean;
  onClose: () => void;
  onSave: (
    input: BranchForm,
  ) => Promise<void>;
}) {
  const [
    form,
    setForm,
  ] = useState<BranchForm>(
    branchFormFrom(
      branch ?? undefined,
    ),
  );

  useEffect(() => {
    setForm(
      branchFormFrom(
        branch ?? undefined,
      ),
    );
  }, [branch]);

  const isEditing =
    branch !== null;

  async function handleSubmit(
    event:
      FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    await onSave(form);
  }

  return (
    <Drawer
      open={open}
      title={
        isEditing
          ? 'Edit branch'
          : 'Add branch'
      }
      subtitle={
        isEditing
          ? 'Update this branch’s contact details and status.'
          : 'Add an operating location for this business.'
      }
      locked={saving}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>

          <Button
            variant="primary"
            loading={saving}
            form="branch-settings-form"
            type="submit"
          >
            {isEditing
              ? 'Save changes'
              : 'Add branch'}
          </Button>
        </>
      }
    >
      <form
        id="branch-settings-form"
        className="settings-form"
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <Field
          label="Branch name"
          htmlFor="settings-branch-name"
        >
          <Input
            id="settings-branch-name"
            value={form.branch_name}
            maxLength={150}
            required
            autoFocus
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                branch_name:
                  event.target.value,
              }));
            }}
          />
        </Field>

        <Field
          label="Branch email"
          htmlFor="settings-branch-email"
        >
          <Input
            id="settings-branch-email"
            type="email"
            value={form.email}
            maxLength={254}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                email:
                  event.target.value,
              }));
            }}
          />
        </Field>

        <Field
          label="Contact number"
          htmlFor="settings-branch-contact"
        >
          <Input
            id="settings-branch-contact"
            type="tel"
            value={
              form.contact_number
            }
            maxLength={50}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                contact_number:
                  event.target.value,
              }));
            }}
          />
        </Field>

        <Field
          label="Address"
          htmlFor="settings-branch-address"
        >
          <Input
            id="settings-branch-address"
            value={form.address}
            maxLength={500}
            onChange={(event) => {
              setForm((current) => ({
                ...current,
                address:
                  event.target.value,
              }));
            }}
          />
        </Field>

        {isEditing ? (
          <label className="settings-switch">
            <input
              type="checkbox"
              checked={
                form.is_active
              }
              onChange={(event) => {
                setForm(
                  (current) => ({
                    ...current,
                    is_active:
                      event.target
                        .checked,
                  }),
                );
              }}
            />

            <span className="settings-switch__control" />

            <span className="settings-switch__content">
              <strong>
                Active branch
              </strong>

              <small>
                Inactive branches
                remain in records but
                cannot be used for new
                work.
              </small>
            </span>
          </label>
        ) : null}
      </form>
    </Drawer>
  );
}

export default function SettingsPage({
  businessId,
  businessName,
}: SettingsPageProps) {
  const [
    activeTab,
    setActiveTab,
  ] = useState<SettingsTab>(
    'general',
  );

  const [
    state,
    setState,
  ] = useState<LoadState>({
    kind: 'loading',
  });

  const [
    preferences,
    setPreferences,
  ] =
    useState<NotificationPreferences | null>(
      null,
    );

  const [
    notice,
    setNotice,
  ] = useState<string | null>(
    null,
  );

  const [
    error,
    setError,
  ] = useState<string | null>(
    null,
  );

  const [
    savingPreferences,
    setSavingPreferences,
  ] = useState(false);

  const [
    branchDrawerOpen,
    setBranchDrawerOpen,
  ] = useState(false);

  const [
    selectedBranch,
    setSelectedBranch,
  ] = useState<Branch | null>(
    null,
  );

  const [
    savingBranch,
    setSavingBranch,
  ] = useState(false);

  const loadWorkspace =
    useCallback(() => {
      setState({
        kind: 'loading',
      });

      setError(null);

      getSettingsWorkspace()
        .then((workspace) => {
          if (
            workspace.business
              .business_id !==
            businessId
          ) {
            throw new Error(
              'The Settings response does not match your current workspace.',
            );
          }

          setPreferences(
            workspace
              .notification_preferences,
          );

          setState({
            kind: 'ready',
            workspace,
          });
        })
        .catch(
          (
            loadError: unknown,
          ) => {
            setState({
              kind: 'error',
              message:
                settingsErrorMessage(
                  loadError,
                ),
            });
          },
        );
    }, [businessId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const workspace =
    state.kind === 'ready'
      ? state.workspace
      : null;

  const canManageBusiness =
    workspace?.access
      .can_manage_business ??
    false;

  const canManageBranches =
    workspace?.access
      .can_manage_branches ??
    false;

  const canViewUsers =
    workspace?.access
      .can_view_users ??
    false;

  const hasPreferenceChanges =
    useMemo(() => {
      if (
        !workspace ||
        !preferences
      ) {
        return false;
      }

      return (
        JSON.stringify(
          preferences,
        ) !==
        JSON.stringify(
          workspace
            .notification_preferences,
        )
      );
    }, [
      preferences,
      workspace,
    ]);

  function updateBusiness(
    business:
      SettingsWorkspace['business'],
  ) {
    if (!workspace) {
      return;
    }

    setState({
      kind: 'ready',
      workspace: {
        ...workspace,
        business,
      },
    });

    setNotice(
      'Business profile saved.',
    );

    setError(null);
  }

  async function savePreferences() {
    if (
      !preferences ||
      !workspace
    ) {
      return;
    }

    setSavingPreferences(true);
    setError(null);
    setNotice(null);

    try {
      const saved =
        await updateNotificationPreferences(
          preferences,
        );

      setState({
        kind: 'ready',
        workspace: {
          ...workspace,
          notification_preferences:
            saved,
        },
      });

      setPreferences(saved);

      setNotice(
        'Notification preferences saved.',
      );
    } catch (saveError) {
      setError(
        settingsErrorMessage(
          saveError,
        ),
      );
    } finally {
      setSavingPreferences(false);
    }
  }

  function openBranchDrawer(
    branch?: Branch,
  ) {
    setSelectedBranch(
      branch ?? null,
    );

    setBranchDrawerOpen(true);
  }

  function closeBranchDrawer() {
    if (savingBranch) {
      return;
    }

    setBranchDrawerOpen(false);
    setSelectedBranch(null);
  }

  async function saveBranch(
    form: BranchForm,
  ) {
    if (!workspace) {
      return;
    }

    setSavingBranch(true);
    setError(null);
    setNotice(null);

    const input:
      CreateBranchInput = {
        branch_name:
          form.branch_name.trim(),
        address:
          toNullable(
            form.address,
          ),
        contact_number:
          toNullable(
            form.contact_number,
          ),
        email:
          toNullable(
            form.email,
          ),
      };

    try {
      const saved =
        selectedBranch
          ? await updateBranch(
              selectedBranch
                .branch_id,
              {
                ...input,
                is_active:
                  form.is_active,
              },
            )
          : await createBranch(
              input,
            );

      const updatedBranches =
        selectedBranch
          ? workspace.branches.map(
              (branch) =>
                branch.branch_id ===
                saved.branch_id
                  ? saved
                  : branch,
            )
          : [
              ...workspace.branches,
              saved,
            ];

      setState({
        kind: 'ready',
        workspace: {
          ...workspace,
          branches:
            updatedBranches,
        },
      });

      setBranchDrawerOpen(false);
      setSelectedBranch(null);

      setNotice(
        selectedBranch
          ? 'Branch updated.'
          : 'Branch added.',
      );
    } catch (saveError) {
      setError(
        settingsErrorMessage(
          saveError,
        ),
      );
    } finally {
      setSavingBranch(false);
    }
  }

  if (state.kind === 'loading') {
    return <LoadingSettings />;
  }

  if (state.kind === 'error') {
    return (
      <section className="settings-workspace">
        <EmptyState
          title="Could not load Settings"
          description={
            state.message
          }
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={
                loadWorkspace
              }
            >
              Try again
            </Button>
          }
        />
      </section>
    );
  }

  if (
    !workspace ||
    !preferences
  ) {
    return null;
  }

  return (
    <section
      className="settings-workspace"
      aria-label="Business settings"
    >
      <header className="settings-workspace__header">
        <div>
          <span className="settings-page__eyebrow">
            Settings
          </span>

          <h1>
            Workspace settings
          </h1>

          <p>
            Manage organisation
            details, personal
            preferences, access
            visibility and security
            information for{' '}
            <strong>
              {workspace.business
                .business_name ||
                businessName}
            </strong>
            .
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={loadWorkspace}
        >
          Refresh
        </Button>
      </header>

      <nav
        className="settings-tabs"
        aria-label="Settings sections"
      >
        {tabs
          .filter((tab) =>
            tab.id === 'users'
              ? canViewUsers
              : true,
          )
          .map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={[
                'settings-tabs__button',
                activeTab === tab.id
                  ? 'is-active'
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-current={
                activeTab === tab.id
                  ? 'page'
                  : undefined
              }
              onClick={() =>
                setActiveTab(
                  tab.id,
                )
              }
            >
              {tab.label}
            </button>
          ))}
      </nav>

      {notice ? (
        <p
          className="settings-feedback settings-feedback--success"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <p
          className="settings-feedback settings-feedback--error"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {activeTab === 'general' ? (
        <BusinessProfilePanel
          business={
            workspace.business
          }
          canManageBusiness={
            canManageBusiness
          }
          onSaved={
            updateBusiness
          }
        />
      ) : null}

      {activeTab ===
      'organisation' ? (
        <Panel
          title="Branches"
          subtitle="Operational locations available to this business."
          actions={
            canManageBranches ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  openBranchDrawer()
                }
              >
                Add branch
              </Button>
            ) : (
              <StatusDot tone="neutral">
                View only
              </StatusDot>
            )
          }
        >
          {workspace.branches
            .length === 0 ? (
            <EmptyState
              title="No branches yet"
              description="Add your first operating location to organise business activity."
              action={
                canManageBranches ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      openBranchDrawer()
                    }
                  >
                    Add branch
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="settings-branches">
              {workspace.branches.map(
                (branch) => (
                  <article
                    key={
                      branch.branch_id
                    }
                    className="settings-branch"
                  >
                    <div className="settings-branch__main">
                      <div>
                        <h3>
                          {
                            branch.branch_name
                          }
                        </h3>

                        <p>
                          {branch.address ??
                            'No address recorded'}
                        </p>
                      </div>

                      <StatusDot
                        tone={
                          branch.is_active
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {branch.is_active
                          ? 'Active'
                          : 'Inactive'}
                      </StatusDot>
                    </div>

                    <dl className="settings-branch__details">
                      <div>
                        <dt>
                          Email
                        </dt>

                        <dd>
                          {branch.email ??
                            'Not provided'}
                        </dd>
                      </div>

                      <div>
                        <dt>
                          Contact
                        </dt>

                        <dd>
                          {branch.contact_number ??
                            'Not provided'}
                        </dd>
                      </div>
                    </dl>

                    {canManageBranches ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          openBranchDrawer(
                            branch,
                          )
                        }
                      >
                        Edit branch
                      </Button>
                    ) : null}
                  </article>
                ),
              )}
            </div>
          )}
        </Panel>
      ) : null}

      {activeTab ===
      'preferences' ? (
        <Panel
          title="Notification preferences"
          subtitle="Choose the in-app updates you want to receive."
          actions={
            <Button
              variant="primary"
              size="sm"
              disabled={
                !hasPreferenceChanges
              }
              loading={
                savingPreferences
              }
              onClick={() => {
                void savePreferences();
              }}
            >
              Save preferences
            </Button>
          }
        >
          <div className="settings-preferences">
            <label className="settings-switch">
              <input
                type="checkbox"
                checked={
                  preferences
                    .in_app_enabled
                }
                onChange={(
                  event,
                ) => {
                  setPreferences(
                    (current) =>
                      current
                        ? {
                            ...current,
                            in_app_enabled:
                              event
                                .target
                                .checked,
                          }
                        : current,
                  );
                }}
              />

              <span className="settings-switch__control" />

              <span className="settings-switch__content">
                <strong>
                  In-app notifications
                </strong>

                <small>
                  Receive non-critical
                  alerts in VISION-OS.
                </small>
              </span>
            </label>

            {[
              {
                key:
                  'compliance_enabled' as const,
                title:
                  'Compliance',
                description:
                  'Requirements, checks and deadlines.',
              },
              {
                key:
                  'actions_enabled' as const,
                title:
                  'Corrective actions',
                description:
                  'Assigned, due and overdue actions.',
              },
              {
                key:
                  'projects_enabled' as const,
                title:
                  'Projects',
                description:
                  'Project and task updates.',
              },
              {
                key:
                  'finance_enabled' as const,
                title:
                  'Finance',
                description:
                  'Invoice and payment reminders.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="settings-switch"
              >
                <input
                  type="checkbox"
                  checked={
                    preferences[
                      item.key
                    ]
                  }
                  disabled={
                    !preferences
                      .in_app_enabled
                  }
                  onChange={(
                    event,
                  ) => {
                    setPreferences(
                      (current) =>
                        current
                          ? {
                              ...current,
                              [item.key]:
                                event
                                  .target
                                  .checked,
                            }
                          : current,
                    );
                  }}
                />

                <span className="settings-switch__control" />

                <span className="settings-switch__content">
                  <strong>
                    {item.title}
                  </strong>

                  <small>
                    {
                      item.description
                    }
                  </small>
                </span>
              </label>
            ))}

            <p className="settings-preferences__note">
              Critical overdue alerts
              remain visible to the
              appropriate people, even
              when category preferences
              are disabled.
            </p>
          </div>
        </Panel>
      ) : null}

      {activeTab === 'users' &&
      canViewUsers ? (
        <UsersPage
          businessId={businessId}
          businessName={
            workspace.business
              .business_name
          }
          branches={
            workspace.branches
          }
        />
      ) : null}

      {activeTab ===
      'security' ? (
        <div className="settings-security-grid">
          <Panel
            title="Access model"
            subtitle="Current VISION-OS access is assigned using fixed system roles."
          >
            <div className="settings-security-list">
              <p>
                Your account is
                signed in as{' '}
                <strong>
                  {
                    workspace
                      .current_user
                      .first_name
                  }{' '}
                  {
                    workspace
                      .current_user
                      .last_name
                  }
                </strong>
                .
              </p>

              <p>
                Role and permission
                changes are
                intentionally controlled
                to protect business and
                finance data.
              </p>
            </div>
          </Panel>

          <Panel
            title="Audit trail"
            subtitle="Review recorded platform activity when you have access."
          >
            {workspace.access
              .can_view_audit ? (
              <Link
                className="settings-security-link"
                to="/audit"
              >
                Open audit trail →
              </Link>
            ) : (
              <p className="settings-security-list">
                Your account does not
                currently have
                permission to view
                audit records.
              </p>
            )}
          </Panel>
        </div>
      ) : null}

      {branchDrawerOpen ? (
        <BranchDrawer
          open={branchDrawerOpen}
          branch={
            selectedBranch
          }
          saving={
            savingBranch
          }
          onClose={
            closeBranchDrawer
          }
          onSave={saveBranch}
        />
      ) : null}
    </section>
  );
}