import { useEffect, useState } from 'react';
import {
  complianceErrorMessage,
  getFramework,
  listFrameworks,
  type FrameworkDetail,
  type FrameworkList,
  type Pagination,
} from '../../lib/complianceApi';
import ComplianceForm from './ComplianceForm';
import './compliance.css';
import AssessmentPanel from './AssessmentPanel';

const PAGE_SIZE = 10;

type Props = {
  businessId: number;
  permissions: string[];
};

type View =
  | { kind: 'list'; offset: number }
  | { kind: 'create' }
  | { kind: 'detail'; frameworkId: number; offset: number };

type Result =
  | { kind: 'list'; data: FrameworkList }
  | { kind: 'detail'; data: FrameworkDetail };

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: Result };

function Pager({
  pagination,
  onChange,
}: {
  pagination: Pagination;
  onChange: (offset: number) => void;
}) {
  const { total, limit, offset } = pagination;
  const start = total === 0 || offset >= total ? 0 : offset + 1;
  const end = Math.min(offset + limit, total);

  return (
    <div className="co-pagination">
      <span>
        {start}–{end} of {total}
      </span>

      <div className="co-actions">
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          Previous
        </button>

        <button
          type="button"
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function formatDate(value: string | null) {
  if (!value) return 'Not set';

  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function Results({
  businessId,
  frameworkId,
  offset,
  canManage,
  permissions,
  onOpen,
  onPage,
  onRetry,
  onRequirementSaved,
}: {
  businessId: number;
  frameworkId: number | null;
  offset: number;
  canManage: boolean;
  permissions: string[];
  onOpen: (id: number) => void;
  onPage: (offset: number) => void;
  onRetry: () => void;
  onRequirementSaved: () => void;
}) {
  const [state, setState] = useState<LoadState>({
    status: 'loading',
  });
  const [adding, setAdding] = useState(false);
  const [selectedRequirement, setSelectedRequirement] = useState<{
    requirement_id: number;
    requirement_title: string;
  } | null>(null);

  const canReadChecks = permissions.includes(
    'compliance.checks.read',
  );

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        let result: Result;

        if (frameworkId === null) {
          const data = await listFrameworks(
            PAGE_SIZE,
            offset,
            controller.signal,
          );

          if (
            !Array.isArray(data.frameworks) ||
            !data.pagination ||
            data.frameworks.some(
              (framework) => framework.business_id !== businessId,
            )
          ) {
            throw new Error('The server returned an unexpected framework list.');
          }

          result = { kind: 'list', data };
        } else {
          const data = await getFramework(
            frameworkId,
            PAGE_SIZE,
            offset,
            controller.signal,
          );

          if (
            !data.framework ||
            data.framework.business_id !== businessId ||
            data.framework.framework_id !== frameworkId ||
            !Array.isArray(data.requirements) ||
            !data.pagination ||
            data.requirements.some(
              (requirement) => requirement.framework_id !== frameworkId,
            )
          ) {
            throw new Error('The server returned unexpected framework details.');
          }

          result = { kind: 'detail', data };
        }

        if (!controller.signal.aborted) {
          setState({ status: 'ready', result });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            message: complianceErrorMessage(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [businessId, frameworkId, offset]);

  if (state.status === 'loading') {
    return (
      <div className="co-panel" role="status">
        Loading compliance information…
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="co-panel">
        <p className="co-error" role="alert">
          {state.message}
        </p>
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }

  if (state.result.kind === 'list') {
    const { frameworks, pagination } = state.result.data;

    return (
      <>
        {frameworks.length === 0 ? (
          <div className="co-panel">
            <h2>
              {offset === 0
                ? 'No frameworks yet'
                : 'No frameworks on this page'}
            </h2>
            <p>
              {offset === 0
                ? 'Create a framework to organise your business requirements.'
                : 'Return to the previous page or refresh the list.'}
            </p>
          </div>
        ) : (
          <div className="co-cards">
            {frameworks.map((framework) => (
              <article
                className="co-panel co-card"
                key={framework.framework_id}
              >
                <div className="co-card-top">
                  <span className="co-eyebrow">Framework</span>
                  <span
                    className={`co-badge ${
                      framework.is_active ? '' : 'co-muted'
                    }`}
                  >
                    {framework.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <h2>{framework.framework_name}</h2>
                <p className="co-authority">
                  {framework.authority || 'Authority not specified'}
                </p>
                <p className="co-description">
                  {framework.description || 'No description provided.'}
                </p>

                <button
                  type="button"
                  onClick={() => onOpen(framework.framework_id)}
                >
                  View requirements →
                </button>
              </article>
            ))}
          </div>
        )}

        <Pager pagination={pagination} onChange={onPage} />
      </>
    );
  }

  const { framework, requirements, pagination } = state.result.data;

  return (
    <>
      <section className="co-panel">
        <div className="co-card-top">
          <span className="co-eyebrow">Framework details</span>
          <span
            className={`co-badge ${
              framework.is_active ? '' : 'co-muted'
            }`}
          >
            {framework.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>

        <h2>{framework.framework_name}</h2>
        <p className="co-authority">
          {framework.authority || 'Authority not specified'}
        </p>
        <p className="co-full-description">
          {framework.description || 'No description provided.'}
        </p>

        {!framework.is_active && (
          <p className="co-notice">
            This framework is inactive. You can view its requirements,
            but new requirements cannot be added.
          </p>
        )}
      </section>

      <div className="co-toolbar">
        <h2>Requirements ({pagination.total})</h2>

        {canManage && framework.is_active && !adding && (
          <button
            type="button"
            className="co-primary"
            onClick={() => setAdding(true)}
          >
            Add requirement
          </button>
        )}
      </div>

      {adding && canManage && framework.is_active && (
        <ComplianceForm
          kind="requirement"
          frameworkId={framework.framework_id}
          onCancel={() => setAdding(false)}
          onSaved={onRequirementSaved}
        />
      )}

      <section className="co-panel">
        {requirements.length === 0 ? (
          <p>
            {offset === 0
              ? 'No requirements yet.'
              : 'No requirements on this page.'}
          </p>
        ) : (
          <div className="co-table-wrap">
            <table>
              <caption className="co-sr-only">
                Requirements for {framework.framework_name}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Requirement</th>
                  <th scope="col">Review frequency</th>
                  <th scope="col">Next due date</th>
                  <th scope="col">Priority</th>
                  {canReadChecks && <th scope="col">Assessments</th>}
                </tr>
              </thead>
              <tbody>
                {requirements.map((requirement) => (
                  <tr key={requirement.requirement_id}>
                    <td>
                      <strong>{requirement.requirement_title}</strong>
                      {requirement.description && (
                        <p className="co-full-description">
                          {requirement.description}
                        </p>
                      )}
                    </td>
                    <td>{requirement.frequency || 'Not set'}</td>
                    <td>{formatDate(requirement.next_due_date)}</td>
                    <td>
                      <span
                        className={`co-badge co-priority-${requirement.priority}`}
                      >
                        {requirement.priority}
                      </span>
                    </td>
                    {canReadChecks && (
                        <td>
                            <button
                                type="button"
                                onClick={() =>
                                    setSelectedRequirement({
                                        requirement_id: requirement.requirement_id,
                                        requirement_title: requirement.requirement_title,
                                    })
                                }
                            >
                                View assessments
                            </button>
                        </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pager pagination={pagination} onChange={onPage} />
      </section>
      {selectedRequirement && canReadChecks && (
        <AssessmentPanel
            key={selectedRequirement.requirement_id}
            requirementId={selectedRequirement.requirement_id}
            requirementTitle={selectedRequirement.requirement_title}
            permissions={permissions}
            frameworkActive={framework.is_active}
            onClose={() => setSelectedRequirement(null)}
        />
      )}
    </>
  );
}

export default function CompliancePage({
  businessId,
  permissions,
}: Props) {
  const [view, setView] = useState<View>({
    kind: 'list',
    offset: 0,
  });
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  const canRead = permissions.includes('compliance.frameworks.read');
  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  if (!canRead) {
    return (
      <section className="co-page">
        <p className="co-error" role="alert">
          You do not have permission to view compliance frameworks.
        </p>
      </section>
    );
  }

  function refresh() {
    setNotice('');
    setRevision((value) => value + 1);
  }

  function goToList() {
    setNotice('');
    setView({ kind: 'list', offset: 0 });
  }

  function openFramework(frameworkId: number) {
    setNotice('');
    setView({ kind: 'detail', frameworkId, offset: 0 });
  }

  function changePage(offset: number) {
    setNotice('');
    setView((current) =>
      current.kind === 'detail'
        ? { ...current, offset }
        : { kind: 'list', offset },
    );
  }

  const frameworkId =
    view.kind === 'detail' ? view.frameworkId : null;
  const offset = view.kind === 'create' ? 0 : view.offset;

  return (
    <section className="co-page" aria-label="Compliance frameworks">
      <header className="co-header">
        <div>
          <span className="co-eyebrow">THE NERVE / COMPLIANCE</span>
          <h1>Frameworks</h1>
          <p>
            Organise your business requirements and keep review dates
            in one place.
          </p>
        </div>

        <div className="co-actions">
          {view.kind !== 'list' && (
            <button type="button" onClick={goToList}>
              Back to frameworks
            </button>
          )}

          {view.kind !== 'create' && (
            <button type="button" onClick={refresh}>
              Refresh
            </button>
          )}

          {view.kind === 'list' && canManage && (
            <button
              type="button"
              className="co-primary"
              onClick={() => {
                setNotice('');
                setView({ kind: 'create' });
              }}
            >
              Create framework
            </button>
          )}
        </div>
      </header>

      {notice && (
        <p className="co-success" role="status">
          {notice}
        </p>
      )}

      {view.kind === 'create' ? (
        canManage ? (
          <ComplianceForm
            kind="framework"
            onCancel={goToList}
            onSaved={(id) => {
              setNotice('Framework created successfully.');
              setView({
                kind: 'detail',
                frameworkId: id,
                offset: 0,
              });
            }}
          />
        ) : (
          <p className="co-error" role="alert">
            You do not have permission to create frameworks.
          </p>
        )
      ) : (
        <Results
          key={`${businessId}:${frameworkId ?? 'list'}:${offset}:${revision}`}
          businessId={businessId}
          frameworkId={frameworkId}
          offset={offset}
          canManage={canManage}
          onOpen={openFramework}
          permissions={permissions}
          onPage={changePage}
          onRetry={refresh}
          onRequirementSaved={() => {
            setNotice(
              'Requirement saved successfully. Use the page controls to find it if needed.',
            );
            setRevision((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}