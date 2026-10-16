import {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import {
  BASE,
  ActionListSchema,
  messageOf,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  ActionStatus,
  CorrectiveAction,
} from '../../lib/complianceCompletionApi';

import {
  getVerificationFeedback,
  listVerificationSubmissions,
} from '../../lib/verificationHubApi';

import type {
  VerificationCorrectiveAction,
  VerificationReviewFeedback,
  VerificationSubmission,
} from '../../lib/verificationHubApi';

import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  Panel,
  Select,
  SkeletonTable,
  StatusDot,
  Table,
  TableCell,
  TableRow,
} from '../../components/ui';

import {
  ActionDrawer,
} from './ActionDrawer';

import {
  VerificationActionDrawer,
} from './VerificationActionDrawer';

import './actions.css';

type Tab =
  | 'active'
  | 'completed'
  | 'all';

type SourceFilter =
  | 'all'
  | 'compliance'
  | 'verification';

type VerificationAction = {
  submission:
    VerificationSubmission;
  review:
    NonNullable<VerificationReviewFeedback>;
  action:
    NonNullable<VerificationCorrectiveAction>;
};

type UnifiedAction =
  | {
      source:
        'compliance';
      key: string;
      status:
        ActionStatus;
      dueDate: string;
      title: string;
      searchText: string;
      standard:
        CorrectiveAction;
    }
  | {
      source:
        'verification';
      key: string;
      status:
        ActionStatus;
      dueDate: string;
      title: string;
      searchText: string;
      verification:
        VerificationAction;
    };

type Load =
  | {
      kind: 'loading';
    }
  | {
      kind: 'error';
      message: string;
    }
  | {
      kind: 'ready';
      actions:
        UnifiedAction[];
    };

const TAB_LABEL: Record<
  Tab,
  string
> = {
  active: 'Open',
  completed: 'Completed',
  all: 'All',
};

const PAGE_SIZE = 20;
const FETCH_SIZE = 100;

function tabStatuses(
  tab: Tab,
): ActionStatus[] {
  if (tab === 'active') {
    return [
      'open',
      'in_progress',
    ];
  }

  if (
    tab === 'completed'
  ) {
    return [
      'completed',
    ];
  }

  return [
    'open',
    'in_progress',
    'completed',
  ];
}

async function loadComplianceActionsForStatus(
  status: ActionStatus,
  signal: AbortSignal,
): Promise<CorrectiveAction[]> {
  const actions:
    CorrectiveAction[] = [];

  let offset = 0;
  let total = 1;

  while (
    offset < total
  ) {
    const page =
      await send(
        query(
          `${BASE}/actions`,
          {
            status,
            limit:
              FETCH_SIZE,
            offset,
          },
        ),
        ActionListSchema,
        { signal },
      );

    actions.push(
      ...page.actions,
    );

    total =
      page.pagination.total;

    const nextOffset =
      page.pagination.offset +
      page.pagination.limit;

    if (
      nextOffset <= offset ||
      page.actions.length ===
        0
    ) {
      break;
    }

    offset =
      nextOffset;
  }

  return actions;
}

async function loadComplianceActions(
  signal: AbortSignal,
): Promise<UnifiedAction[]> {
  const groups =
    await Promise.all(
      (
        [
          'open',
          'in_progress',
          'completed',
        ] as ActionStatus[]
      ).map(
        (status) =>
          loadComplianceActionsForStatus(
            status,
            signal,
          ),
      ),
    );

  return groups
    .flat()
    .map(
      (
        action,
      ): UnifiedAction => ({
        source:
          'compliance',
        key:
          `compliance:${action.action_id}`,
        status:
          action.status,
        dueDate:
          action.due_date,
        title:
          action.action_title,
        searchText: [
          action.action_title,
          action.description ??
            '',
          action.framework_name,
          action.requirement_title,
          action.assignee_name,
        ]
          .join(' ')
          .toLowerCase(),
        standard:
          action,
      }),
    );
}

async function loadVerificationActions(
  signal: AbortSignal,
): Promise<UnifiedAction[]> {
  const result =
    await listVerificationSubmissions(
      signal,
    );

  const candidates =
    result.submissions.filter(
      (submission) =>
        submission.status ===
        'returned_for_action',
    );

  const records =
    await Promise.all(
      candidates.map(
        async (
          submission,
        ): Promise<
          UnifiedAction | null
        > => {
          const feedback =
            await getVerificationFeedback(
              submission.verification_submission_id,
              signal,
            );

          if (
            !feedback.review ||
            !feedback.action
          ) {
            return null;
          }

          const record:
            VerificationAction = {
            submission,
            review:
              feedback.review,
            action:
              feedback.action,
          };

          return {
            source:
              'verification',
            key:
              `verification:${feedback.action.verification_corrective_action_id}`,
            status:
              feedback.action.status,
            dueDate:
              feedback.action.due_date,
            title:
              feedback.action.action_title,
            searchText: [
              feedback.action.action_title,
              feedback.action.description,
              feedback.review.reviewer_name,
              feedback.review.decision_comment ??
                '',
              submission.submission_reference,
              submission.scheme_name ??
                '',
              submission.authority_name ??
                '',
            ]
              .join(' ')
              .toLowerCase(),
            verification:
              record,
          };
        },
      ),
    );

  return records.filter(
    (
      item,
    ): item is UnifiedAction =>
      item !== null,
  );
}

export function ActionsPage({
  currentUserId,
  permissions,
}: {
  currentUserId: number;
  permissions: string[];
}) {
  const [
    tab,
    setTab,
  ] = useState<Tab>(
    'active',
  );

  const [
    source,
    setSource,
  ] = useState<SourceFilter>(
    'all',
  );

  const [
    search,
    setSearch,
  ] = useState('');

  const [
    debouncedSearch,
    setDebouncedSearch,
  ] = useState('');

  const [
    due,
    setDue,
  ] = useState('');

  const [
    offset,
    setOffset,
  ] = useState(0);

  const [
    revision,
    setRevision,
  ] = useState(0);

  const [
    state,
    setState,
  ] = useState<Load>({
    kind: 'loading',
  });

  const {
    actionId:
      actionIdParam,
  } = useParams<{
    actionId: string;
  }>();

  const [
    searchParams,
  ] = useSearchParams();

  const navigate =
    useNavigate();

  const selectedStandardId =
    actionIdParam
      ? Number(
          actionIdParam,
        )
      : null;

  const selectedVerificationId =
    searchParams.get(
      'source',
    ) === 'verification'
      ? Number(
          searchParams.get(
            'action',
          ) ?? '',
        )
      : null;

  const selectedSubmissionId =
    searchParams.get(
      'source',
    ) === 'verification'
      ? Number(
          searchParams.get(
            'submission',
          ) ?? '',
        )
      : null;

  const canManage =
    permissions.includes(
      'corrective_actions.manage',
    );

  const canUpdateAssigned =
    permissions.includes(
      'corrective_actions.update_assigned',
    );

  const canReadUsers =
    permissions.includes(
      'users.read',
    );

  const canReadVerification =
    permissions.includes(
      'verification_hub.read',
    );

  useEffect(() => {
    const timer =
      window.setTimeout(
        () =>
          setDebouncedSearch(
            search
              .trim()
              .toLowerCase(),
          ),
        250,
      );

    return () =>
      window.clearTimeout(
        timer,
      );
  }, [search]);

  useEffect(() => {
    const controller =
      new AbortController();

    async function load() {
      try {
        setState({
          kind: 'loading',
        });

        const [
          complianceActions,
          verificationActions,
        ] =
          await Promise.all([
            loadComplianceActions(
              controller.signal,
            ),
            canReadVerification
              ? loadVerificationActions(
                  controller.signal,
                )
              : Promise.resolve(
                  [],
                ),
          ]);

        if (
          controller.signal
            .aborted
        ) {
          return;
        }

        setState({
          kind: 'ready',
          actions: [
            ...complianceActions,
            ...verificationActions,
          ].sort(
            (
              first,
              second,
            ) => {
              if (
                first.dueDate !==
                second.dueDate
              ) {
                return first.dueDate.localeCompare(
                  second.dueDate,
                );
              }

              return first.title.localeCompare(
                second.title,
              );
            },
          ),
        });
      } catch (error) {
        if (
          controller.signal
            .aborted
        ) {
          return;
        }

        setState({
          kind: 'error',
          message:
            messageOf(error),
        });
      }
    }

    void load();

    return () =>
      controller.abort();
  }, [
    canReadVerification,
    revision,
  ]);

  const filteredActions =
    useMemo(() => {
      if (
        state.kind !==
        'ready'
      ) {
        return [];
      }

      const statuses =
        tabStatuses(tab);

      return state.actions.filter(
        (action) => {
          if (
            !statuses.includes(
              action.status,
            )
          ) {
            return false;
          }

          if (
            source !== 'all' &&
            action.source !==
              source
          ) {
            return false;
          }

          if (
            debouncedSearch &&
            !action.searchText.includes(
              debouncedSearch,
            )
          ) {
            return false;
          }

          return matchesDue(
            action,
            due,
          );
        },
      );
    }, [
      debouncedSearch,
      due,
      source,
      state,
      tab,
    ]);

  const totalPages =
    Math.ceil(
      filteredActions.length /
        PAGE_SIZE,
    );

  const visibleActions =
    filteredActions.slice(
      offset,
      offset + PAGE_SIZE,
    );

  const selectedStandardAction =
    selectedStandardId !==
      null &&
    Number.isInteger(
      selectedStandardId,
    ) &&
    state.kind === 'ready'
      ? state.actions.find(
          (
            action,
          ) =>
            action.source ===
              'compliance' &&
            action.standard
              .action_id ===
              selectedStandardId,
        )
      : undefined;

  const selectedVerificationAction =
    state.kind === 'ready'
      ? state.actions.find(
          (
            action,
          ) =>
            action.source ===
              'verification' &&
            (
              (
                selectedVerificationId !==
                  null &&
                Number.isInteger(
                  selectedVerificationId,
                ) &&
                action.verification
                  .action
                  .verification_corrective_action_id ===
                  selectedVerificationId
              ) ||
              (
                selectedSubmissionId !==
                  null &&
                Number.isInteger(
                  selectedSubmissionId,
                ) &&
                action.verification
                  .submission
                  .verification_submission_id ===
                  selectedSubmissionId
              )
            ),
        )
      : undefined;

  function refresh() {
    setRevision(
      (value) =>
        value + 1,
    );
  }

  function closeDrawer() {
    navigate('/actions');
  }

  function openAction(
    action: UnifiedAction,
  ) {
    if (
      action.source ===
      'compliance'
    ) {
      navigate(
        `/actions/${action.standard.action_id}`,
      );

      return;
    }

    navigate(
      `/actions?source=verification&action=${action.verification.action.verification_corrective_action_id}`,
    );
  }

  return (
    <div className="actions">
      <PageHeader
        title="Corrective actions"
        description="Track assessment findings and verification review work in one place."
      />

      <nav
        className="actions__tabs"
        aria-label="Action filters"
      >
        {(
          [
            'active',
            'completed',
            'all',
          ] as const
        ).map(
          (value) => (
            <button
              key={value}
              type="button"
              className={
                tab === value
                  ? 'actions__tab is-active'
                  : 'actions__tab'
              }
              aria-pressed={
                tab === value
              }
              onClick={() => {
                setTab(
                  value,
                );

                setOffset(0);
              }}
            >
              {
                TAB_LABEL[
                  value
                ]
              }

              {tab === value &&
                state.kind ===
                  'ready' && (
                  <span className="actions__tab-count">
                    {
                      filteredActions.length
                    }
                  </span>
                )}
            </button>
          ),
        )}
      </nav>

      <div className="actions__filters">
        <Input
          type="search"
          placeholder="Search actions, requirements or submissions"
          value={search}
          onChange={(
            event,
          ) => {
            setSearch(
              event.target
                .value,
            );

            setOffset(0);
          }}
        />

        <Select
          value={source}
          onChange={(
            event,
          ) => {
            setSource(
              event.target
                .value as SourceFilter,
            );

            setOffset(0);
          }}
        >
          <option value="all">
            All sources
          </option>

          <option value="compliance">
            Compliance assessments
          </option>

          {canReadVerification && (
            <option value="verification">
              Verification reviews
            </option>
          )}
        </Select>

        <Select
          value={due}
          onChange={(
            event,
          ) => {
            setDue(
              event.target
                .value,
            );

            setOffset(0);
          }}
        >
          <option value="">
            All due dates
          </option>

          <option value="overdue">
            Overdue
          </option>

          <option value="upcoming">
            Next 7 days
          </option>
        </Select>

        <Button
          variant="secondary"
          onClick={refresh}
        >
          Refresh
        </Button>
      </div>

      {state.kind ===
        'loading' && (
        <Panel tight>
          <SkeletonTable
            rows={6}
            columns={4}
          />
        </Panel>
      )}

      {state.kind ===
        'error' && (
        <Panel>
          <EmptyState
            title="Could not load actions"
            description={
              state.message
            }
            action={
              <Button
                variant="secondary"
                onClick={
                  refresh
                }
              >
                Try again
              </Button>
            }
          />
        </Panel>
      )}

      {state.kind ===
        'ready' && (
        <Panel tight>
          {visibleActions.length ===
          0 ? (
            <EmptyState
              title={
                debouncedSearch ||
                due ||
                source !==
                  'all'
                  ? 'No actions match these filters'
                  : tab ===
                      'completed'
                    ? 'No completed actions yet'
                    : canManage
                      ? 'No corrective actions yet'
                      : 'No actions assigned to you'
              }
              description={
                debouncedSearch ||
                due ||
                source !==
                  'all'
                  ? 'Try a different search, source or date filter.'
                  : tab ===
                      'completed'
                    ? 'Completed actions appear here.'
                    : 'Assessment and verification actions will appear here when work is required.'
              }
            />
          ) : (
            <>
              <Table
                caption="Corrective actions"
                columns={[
                  {
                    key: 'title',
                    label:
                      'Action',
                  },
                  {
                    key: 'assigned',
                    label:
                      'Responsible',
                    width:
                      '180px',
                  },
                  {
                    key: 'due',
                    label:
                      'Due',
                    width:
                      '140px',
                  },
                  {
                    key: 'status',
                    label:
                      'Status',
                    width:
                      '160px',
                  },
                ]}
              >
                {visibleActions.map(
                  (action) => (
                    <ActionRow
                      key={
                        action.key
                      }
                      action={
                        action
                      }
                      onOpen={() =>
                        openAction(
                          action,
                        )
                      }
                    />
                  ),
                )}
              </Table>

              {totalPages >
                1 && (
                <div className="actions__pager">
                  <span>
                    {offset +
                      1}
                    –
                    {Math.min(
                      offset +
                        PAGE_SIZE,
                      filteredActions.length,
                    )}{' '}
                    of{' '}
                    {
                      filteredActions.length
                    }
                  </span>

                  <div className="row row-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={
                        offset ===
                        0
                      }
                      onClick={() =>
                        setOffset(
                          (
                            value,
                          ) =>
                            Math.max(
                              0,
                              value -
                                PAGE_SIZE,
                            ),
                        )
                      }
                    >
                      Previous
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={
                        offset +
                          PAGE_SIZE >=
                        filteredActions.length
                      }
                      onClick={() =>
                        setOffset(
                          (
                            value,
                          ) =>
                            value +
                            PAGE_SIZE,
                        )
                      }
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </Panel>
      )}

      {selectedStandardAction?.source ===
        'compliance' && (
        <ActionDrawer
          key={
            selectedStandardAction
              .key
          }
          action={
            selectedStandardAction
              .standard
          }
          canManage={
            canManage
          }
          canUpdateAssigned={
            canUpdateAssigned
          }
          canReadUsers={
            canReadUsers
          }
          currentUserId={
            currentUserId
          }
          onClose={
            closeDrawer
          }
          onChanged={
            refresh
          }
        />
      )}

      {selectedVerificationAction?.source ===
        'verification' && (
        <VerificationActionDrawer
          key={
            selectedVerificationAction
              .key
          }
          submission={
            selectedVerificationAction
              .verification
              .submission
          }
          review={
            selectedVerificationAction
              .verification
              .review
          }
          action={
            selectedVerificationAction
              .verification
              .action
          }
          onClose={
            closeDrawer
          }
          onChanged={
            refresh
          }
        />
      )}
    </div>
  );
}

function ActionRow({
  action,
  onOpen,
}: {
  action: UnifiedAction;
  onOpen: () => void;
}) {
  const isCompleted =
    action.status ===
    'completed';

  const overdue =
    !isCompleted &&
    action.dueDate <
      todayIso();

  const tone =
    action.status ===
    'completed'
      ? 'success'
      : action.status ===
          'in_progress'
        ? 'info'
        : overdue
          ? 'danger'
          : 'neutral';

  const label =
    action.status ===
    'completed'
      ? 'Completed'
      : action.status ===
          'in_progress'
        ? 'In progress'
        : overdue
          ? 'Overdue'
          : 'Open';

  const meta =
    action.source ===
    'compliance'
      ? `${action.standard.framework_name} · ${action.standard.requirement_title}`
      : `Verification review · ${action.verification.submission.submission_reference}`;

  const responsible =
    action.source ===
    'compliance'
      ? action.standard.assignee_name
      : 'Business owner';

  return (
    <TableRow
      onClick={onOpen}
      attention={
        overdue
          ? 'danger'
          : null
      }
    >
      <TableCell>
        <div className="actions__cell-title">
          {action.title}
        </div>

        <div className="actions__cell-meta">
          {meta}
        </div>
      </TableCell>

      <TableCell muted>
        {responsible}
      </TableCell>

      <TableCell muted>
        {formatDate(
          action.dueDate,
        )}
      </TableCell>

      <TableCell>
        <StatusDot tone={tone}>
          {label}
        </StatusDot>
      </TableCell>
    </TableRow>
  );
}

function matchesDue(
  action: UnifiedAction,
  filter: string,
): boolean {
  if (!filter) {
    return true;
  }

  if (
    action.status ===
    'completed'
  ) {
    return false;
  }

  const today =
    todayIso();

  if (
    filter ===
    'overdue'
  ) {
    return (
      action.dueDate <
      today
    );
  }

  if (
    filter ===
    'upcoming'
  ) {
    const end =
      new Date();

    end.setDate(
      end.getDate() + 7,
    );

    const endIso = [
      end.getFullYear(),
      String(
        end.getMonth() + 1,
      ).padStart(2, '0'),
      String(
        end.getDate(),
      ).padStart(2, '0'),
    ].join('-');

    return (
      action.dueDate >=
        today &&
      action.dueDate <=
        endIso
    );
  }

  return true;
}

function todayIso(): string {
  const now =
    new Date();

  return [
    now.getFullYear(),
    String(
      now.getMonth() + 1,
    ).padStart(2, '0'),
    String(
      now.getDate(),
    ).padStart(2, '0'),
  ].join('-');
}

function formatDate(
  value: string,
): string {
  const [
    year,
    month,
    day,
  ] = value.split('-');

  return `${day}/${month}/${year}`;
}