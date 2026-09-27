import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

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

import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonTable } from '../../components/ui/Skeleton';
import { StatusDot } from '../../components/ui/StatusDot';

import {
  Table,
  TableRow,
  TableCell,
} from '../../components/ui/Table';

import { ActionDrawer } from './ActionDrawer';
import './actions.css';

type Tab = 'active' | 'completed' | 'all';

const TAB_LABEL: Record<Tab, string> = {
  active: 'Open',
  completed: 'Completed',
  all: 'All',
};

function tabStatuses(tab: Tab): ActionStatus[] {
  if (tab === 'active') return ['open', 'in_progress'];
  if (tab === 'completed') return ['completed'];
  return ['open', 'in_progress', 'completed'];
}

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready';
      actions: CorrectiveAction[];
      total: number;
    };

const PAGE_SIZE = 20;
const FETCH_SIZE = 100;

async function loadAllForStatus(
  status: ActionStatus,
  search: string,
  due: string,
  signal: AbortSignal,
) {
  const actions: CorrectiveAction[] = [];
  let offset = 0;
  let total = 1;

  while (offset < total) {
    const page = await send(
      query(`${BASE}/actions`, {
        status,
        q: search || undefined,
        due: due || undefined,
        limit: FETCH_SIZE,
        offset,
      }),
      ActionListSchema,
      { signal },
    );

    actions.push(...page.actions);
    total = page.pagination.total;

    const nextOffset = page.pagination.offset + page.pagination.limit;
    if (nextOffset <= offset || page.actions.length === 0) break;
    offset = nextOffset;
  }

  return actions;
}

async function loadAllActions(
  tab: Tab,
  search: string,
  due: string,
  signal: AbortSignal,
) {
  const statuses = tabStatuses(tab);
  const groups = await Promise.all(
    statuses.map((status) =>
      loadAllForStatus(status, search, due, signal),
    ),
  );

  return groups
    .flat()
    .sort((a, b) => {
      if (a.due_date !== b.due_date) {
        return a.due_date.localeCompare(b.due_date);
      }

      return a.action_id - b.action_id;
    });
}

export function ActionsPage({
  currentUserId,
  permissions,
}: {
  currentUserId: number;
  permissions: string[];
}) {
  const [tab, setTab] = useState<Tab>('active');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [due, setDue] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Load>({ kind: 'loading' });

  const { actionId: actionIdParam } = useParams<{
    actionId: string;
  }>();

  const navigate = useNavigate();
  const selectedId = actionIdParam ? Number(actionIdParam) : null;

  const canManage = permissions.includes(
    'corrective_actions.manage',
  );
  const canUpdateAssigned = permissions.includes(
    'corrective_actions.update_assigned',
  );
  const canReadUsers = permissions.includes('users.read');

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      250,
    );

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const actions = await loadAllActions(
          tab,
          debouncedSearch,
          due,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            actions,
            total: actions.length,
          });
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          message: messageOf(error),
        });
      }
    }

    void load();

    return () => controller.abort();
  }, [tab, debouncedSearch, due, revision]);

  const totalPages = useMemo(
    () =>
      Math.ceil(
        (state.kind === 'ready' ? state.total : 0) / PAGE_SIZE,
      ),
    [state],
  );

  const visibleActions =
    state.kind === 'ready'
      ? state.actions.slice(offset, offset + PAGE_SIZE)
      : [];

  function refresh() {
    setRevision((value) => value + 1);
  }

  function openAction(id: number) {
    navigate(`/actions/${id}`);
  }

  function closeDrawer() {
    navigate('/actions');
  }

  const selectedAction =
    selectedId !== null && state.kind === 'ready'
      ? state.actions.find((action) => action.action_id === selectedId)
      : undefined;

  return (
    <div className="actions">
      <PageHeader
        title="Corrective actions"
        description="Track the work needed to address assessment findings."
      />

      <nav className="actions__tabs" aria-label="Action filters">
        {(['active', 'completed', 'all'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={
              tab === value
                ? 'actions__tab is-active'
                : 'actions__tab'
            }
            aria-pressed={tab === value}
            onClick={() => {
              setTab(value);
              setOffset(0);
            }}
          >
            {TAB_LABEL[value]}
            {state.kind === 'ready' && tab === value && (
              <span className="actions__tab-count">
                {state.total}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="actions__filters">
        <Input
          type="search"
          placeholder="Search action title"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOffset(0);
          }}
        />

        <Select
          value={due}
          onChange={(event) => {
            setDue(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">All due dates</option>
          <option value="overdue">Overdue</option>
          <option value="upcoming">Next 7 days</option>
        </Select>

        <Button variant="secondary" onClick={refresh}>
          Refresh
        </Button>
      </div>

      {state.kind === 'loading' && (
        <Panel tight>
          <SkeletonTable rows={6} columns={4} />
        </Panel>
      )}

      {state.kind === 'error' && (
        <Panel>
          <EmptyState
            title="Could not load actions"
            description={state.message}
            action={
              <Button variant="secondary" onClick={refresh}>
                Try again
              </Button>
            }
          />
        </Panel>
      )}

      {state.kind === 'ready' && (
        <Panel tight>
          {visibleActions.length === 0 ? (
            <EmptyState
              title={
                debouncedSearch || due
                  ? 'No actions match these filters'
                  : tab === 'completed'
                    ? 'No completed actions yet'
                    : canManage
                      ? 'No corrective actions yet'
                      : 'No actions assigned to you'
              }
              description={
                debouncedSearch || due
                  ? 'Try a different search or date filter.'
                  : tab === 'completed'
                    ? 'Completed actions appear here.'
                    : canManage
                      ? 'Create an action from a non-compliant or partially compliant assessment.'
                      : 'Assigned corrective actions will appear here.'
              }
            />
          ) : (
            <>
              <Table
                caption="Corrective actions"
                columns={[
                  { key: 'title', label: 'Action' },
                  {
                    key: 'assigned',
                    label: 'Assigned',
                    width: '180px',
                  },
                  { key: 'due', label: 'Due', width: '140px' },
                  {
                    key: 'status',
                    label: 'Status',
                    width: '160px',
                  },
                ]}
              >
                {visibleActions.map((action) => (
                  <ActionRow
                    key={action.action_id}
                    action={action}
                    onOpen={() => openAction(action.action_id)}
                  />
                ))}
              </Table>

              {totalPages > 1 && (
                <div className="actions__pager">
                  <span>
                    {offset + 1}–
                    {Math.min(offset + PAGE_SIZE, state.total)} of{' '}
                    {state.total}
                  </span>

                  <div className="row row-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={offset === 0}
                      onClick={() =>
                        setOffset((value) =>
                          Math.max(0, value - PAGE_SIZE),
                        )
                      }
                    >
                      Previous
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={offset + PAGE_SIZE >= state.total}
                      onClick={() =>
                        setOffset((value) => value + PAGE_SIZE)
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

      {selectedAction && (
        <ActionDrawer
          key={selectedAction.action_id}
          action={selectedAction}
          canManage={canManage}
          canUpdateAssigned={canUpdateAssigned}
          canReadUsers={canReadUsers}
          currentUserId={currentUserId}
          onClose={closeDrawer}
          onChanged={refresh}
        />
      )}
    </div>
  );
}

function ActionRow({
  action,
  onOpen,
}: {
  action: CorrectiveAction;
  onOpen: () => void;
}) {
  const isCompleted = action.status === 'completed';
  const overdue = !isCompleted && action.due_date < todayIso();

  const tone =
    action.status === 'completed'
      ? 'success'
      : action.status === 'in_progress'
        ? 'info'
        : overdue
          ? 'danger'
          : 'neutral';

  const label =
    action.status === 'completed'
      ? 'Completed'
      : action.status === 'in_progress'
        ? 'In progress'
        : overdue
          ? 'Overdue'
          : 'Open';

  return (
    <TableRow
      onClick={onOpen}
      attention={overdue ? 'danger' : null}
    >
      <TableCell>
        <div className="actions__cell-title">
          {action.action_title}
        </div>
        <div className="actions__cell-meta">
          {action.framework_name} · {action.requirement_title}
        </div>
      </TableCell>

      <TableCell muted>{action.assignee_name}</TableCell>
      <TableCell muted>{formatDate(action.due_date)}</TableCell>

      <TableCell>
        <StatusDot tone={tone}>{label}</StatusDot>
      </TableCell>
    </TableRow>
  );
}

function todayIso() {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

function formatDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}