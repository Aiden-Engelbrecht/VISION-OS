import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import {
  BASE,
  FrameworkListSchema,
  messageOf,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Framework,
} from '../../lib/complianceCompletionApi';

import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { StatusDot } from '../../components/ui/StatusDot';

import { FrameworkDetail } from './FrameworkDetail';
import { RequirementDrawer } from './RequirementDrawer';
import { ComplianceSidebar } from './ComplianceSidebar';
import ComplianceForm from './ComplianceForm';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; frameworks: Framework[] };

export function FrameworksPage({
  permissions,
}: {
  permissions: string[];
}) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const [showArchived, setShowArchived] = useState(false);

  const {
    frameworkId: frameworkIdParam,
    requirementId: requirementIdParam,
  } = useParams<{
    frameworkId: string;
    requirementId: string;
  }>();

  const navigate = useNavigate();

  const selectedId = frameworkIdParam
    ? Number(frameworkIdParam)
    : null;

  const requirementId = requirementIdParam
    ? Number(requirementIdParam)
    : null;

  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(search.trim());
    }, 250);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();

    send(
      query(`${BASE}/frameworks`, {
        q: debounced || undefined,
        limit: 100,
        offset: 0,
      }),
      FrameworkListSchema,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            frameworks: data.frameworks,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: messageOf(error),
          });
        }
      });

    return () => controller.abort();
  }, [debounced, attempt]);

  const { active, inactive } = useMemo(() => {
    if (state.kind !== 'ready') {
      return { active: [], inactive: [] };
    }

    const act: Framework[] = [];
    const inact: Framework[] = [];

    for (const framework of state.frameworks) {
      if (framework.is_active) {
        act.push(framework);
      } else {
        inact.push(framework);
      }
    }

    return { active: act, inactive: inact };
  }, [state]);

  function openFramework(id: number) {
    navigate(`/compliance/frameworks/${id}`);
  }

  function refresh() {
    setCreating(false);
    setAttempt((v) => v + 1);
    setRevision((v) => v + 1);
  }

  return (
    <>
      <div className="compliance__workspace">
        <aside className="compliance__list">
          <div className="compliance__list-search">
            <Input
              type="search"
              placeholder="Search frameworks"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          {canManage && !creating && (
            <div className="compliance__list-action">
              <Button
                variant="secondary"
                size="sm"
                block
                onClick={() => setCreating(true)}
              >
                + Create custom framework
              </Button>
            </div>
          )}

          {state.kind === 'loading' && (
            <div className="compliance__list-skeletons">
              {Array.from({ length: 5 }, (_, i) => (
                <div className="compliance__list-skeleton" key={i}>
                  <Skeleton width="70%" height={14} />
                  <Skeleton width="40%" height={11} />
                </div>
              ))}
            </div>
          )}

          {state.kind === 'error' && (
            <div className="compliance__list-error">
              <p>{state.message}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAttempt((v) => v + 1)}
              >
                Retry
              </Button>
            </div>
          )}

          {state.kind === 'ready' &&
            active.length === 0 &&
            inactive.length === 0 && (
              <EmptyState
                title={
                  debounced
                    ? 'No frameworks match'
                    : 'No frameworks yet'
                }
                description={
                  debounced
                    ? 'Try a different search term.'
                    : 'Adopt a framework from THE NERVE, or create a custom one.'
                }
                action={
                  !debounced && canManage ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setCreating(true)}
                    >
                      Create custom framework
                    </Button>
                  ) : undefined
                }
              />
            )}

          {state.kind === 'ready' &&
            active.length > 0 &&
            active.map((framework) => (
              <FrameworkListItem
                key={framework.framework_id}
                framework={framework}
                selected={framework.framework_id === selectedId}
                onSelect={() =>
                  openFramework(framework.framework_id)
                }
              />
            ))}

          {state.kind === 'ready' &&
            active.length === 0 &&
            inactive.length > 0 && (
              <p className="compliance__list-notice">
                No active frameworks. Show archived below.
              </p>
            )}

          {state.kind === 'ready' && inactive.length > 0 && (
            <details
              className="compliance__list-archived"
              open={showArchived}
              onToggle={(event) =>
                setShowArchived(
                  (event.target as HTMLDetailsElement).open,
                )
              }
            >
              <summary className="compliance__list-archived-summary">
                Archived ({inactive.length})
              </summary>

              <div className="compliance__list-archived-body">
                {inactive.map((framework) => (
                  <FrameworkListItem
                    key={framework.framework_id}
                    framework={framework}
                    selected={
                      framework.framework_id === selectedId
                    }
                    onSelect={() =>
                      openFramework(framework.framework_id)
                    }
                  />
                ))}
              </div>
            </details>
          )}
        </aside>

        <section className="compliance__detail">
          {creating && canManage ? (
            <ComplianceForm
              kind="framework"
              onSaved={(id) => {
                setCreating(false);
                setAttempt((v) => v + 1);
                setRevision((v) => v + 1);
                navigate(`/compliance/frameworks/${id}`);
              }}
              onCancel={() => setCreating(false)}
            />
          ) : selectedId !== null && Number.isFinite(selectedId) ? (
            <FrameworkDetail
              key={selectedId}
              frameworkId={selectedId}
              permissions={permissions}
              onChange={refresh}
            />
          ) : (
            <div className="compliance__detail-empty">
              <EmptyState
                title="Select a framework"
                description="Choose a framework on the left to view its requirements."
              />
            </div>
          )}
        </section>

        <ComplianceSidebar refreshKey={revision} />
      </div>

      {selectedId !== null &&
        Number.isFinite(selectedId) &&
        requirementId !== null &&
        Number.isFinite(requirementId) && (
          <RequirementDrawer
            key={requirementId}
            frameworkId={selectedId}
            requirementId={requirementId}
            permissions={permissions}
            onClose={() =>
              navigate(`/compliance/frameworks/${selectedId}`)
            }
          />
        )}
    </>
  );
}

function FrameworkListItem({
  framework,
  selected,
  onSelect,
}: {
  framework: Framework;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={
        selected
          ? 'compliance__list-item is-active'
          : 'compliance__list-item'
      }
      onClick={onSelect}
      title={framework.framework_name}
    >
      <div className="compliance__list-item-name truncate">
        {framework.framework_name}
      </div>

      <div className="compliance__list-item-meta">
        <StatusDot tone="neutral">
          <span className="truncate">
            {framework.authority ?? 'No authority'}
          </span>
        </StatusDot>
      </div>
    </button>
  );
}