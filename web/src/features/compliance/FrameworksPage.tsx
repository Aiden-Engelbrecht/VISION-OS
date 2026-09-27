import { useEffect, useState } from 'react';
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
import { Badge } from '../../components/ui/Badge';

import { FrameworkDetail } from './FrameworkDetail';
import { RequirementDrawer } from './RequirementDrawer';
import { ComplianceSidebar } from './ComplianceSidebar';
import ComplianceForm from './ComplianceForm';

type Load =
  | { kind: 'loading'; key: string }
  | { kind: 'error'; key: string; message: string }
  | { kind: 'ready'; key: string; frameworks: Framework[] };

async function loadAllFrameworks(
  search: string,
  signal: AbortSignal,
) {
  const frameworks: Framework[] = [];
  let offset = 0;
  let total = 1;

  while (offset < total) {
    const page = await send(
      query(`${BASE}/frameworks`, {
        q: search || undefined,
        limit: 100,
        offset,
      }),
      FrameworkListSchema,
      { signal },
    );

    frameworks.push(...page.frameworks);
    total = page.pagination.total;

    const nextOffset = page.pagination.offset + page.pagination.limit;

    if (nextOffset <= offset || page.frameworks.length === 0) {
      break;
    }

    offset = nextOffset;
  }

  return frameworks;
}

export function FrameworksPage({
  permissions,
}: {
  permissions: string[];
}) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [state, setState] = useState<Load>({
    kind: 'loading',
    key: '',
  });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);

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

  const requestKey = `${debounced}:${attempt}`;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(search.trim());
    }, 250);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const frameworks = await loadAllFrameworks(
          debounced,
          controller.signal,
        );

        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            key: requestKey,
            frameworks,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            key: requestKey,
            message: messageOf(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [debounced, attempt, requestKey]);

  const visibleState: Load =
    state.key === requestKey
      ? state
      : { kind: 'loading', key: requestKey };

  function openFramework(id: number) {
    navigate(`/compliance/frameworks/${id}`);
  }

  function refresh() {
    setCreating(false);
    setAttempt((value) => value + 1);
    setRevision((value) => value + 1);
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
                + New framework
              </Button>
            </div>
          )}

          {visibleState.kind === 'loading' && (
            <div className="compliance__list-skeletons">
              {Array.from({ length: 5 }, (_, index) => (
                <div
                  className="compliance__list-skeleton"
                  key={index}
                >
                  <Skeleton width="70%" height={14} />
                  <Skeleton width="40%" height={11} />
                </div>
              ))}
            </div>
          )}

          {visibleState.kind === 'error' && (
            <div className="compliance__list-error">
              <p>{visibleState.message}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Retry
              </Button>
            </div>
          )}

          {visibleState.kind === 'ready' &&
            visibleState.frameworks.length === 0 && (
              <EmptyState
                title={
                  debounced
                    ? 'No frameworks match'
                    : 'No frameworks yet'
                }
                description={
                  debounced
                    ? 'Try a different search term.'
                    : canManage
                      ? 'Create your first framework to organise obligations.'
                      : 'Ask an administrator to create a framework.'
                }
                action={
                  !debounced && canManage ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setCreating(true)}
                    >
                      Create framework
                    </Button>
                  ) : undefined
                }
              />
            )}

          {visibleState.kind === 'ready' &&
            visibleState.frameworks.map((framework) => {
              const active =
                framework.framework_id === selectedId;

              return (
                <button
                  key={framework.framework_id}
                  type="button"
                  className={
                    active
                      ? 'compliance__list-item is-active'
                      : 'compliance__list-item'
                  }
                  onClick={() =>
                    openFramework(framework.framework_id)
                  }
                >
                  <div className="compliance__list-item-top">
                    <span className="compliance__list-item-name">
                      {framework.framework_name}
                    </span>

                    {!framework.is_active && (
                      <Badge tone="neutral">Inactive</Badge>
                    )}
                  </div>

                  <div className="compliance__list-item-meta">
                    <StatusDot tone="neutral">
                      {framework.authority ?? 'No authority'}
                    </StatusDot>
                  </div>
                </button>
              );
            })}
        </aside>

        <section className="compliance__detail">
          {creating && canManage ? (
            <ComplianceForm
              kind="framework"
              onSaved={(id) => {
                setCreating(false);
                setAttempt((value) => value + 1);
                setRevision((value) => value + 1);
                navigate(`/compliance/frameworks/${id}`);
              }}
              onCancel={() => setCreating(false)}
            />
          ) : selectedId !== null &&
            Number.isFinite(selectedId) ? (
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