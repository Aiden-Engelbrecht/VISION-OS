import { useState } from 'react';

import AssessmentPanel from '../compliance/AssessmentPanel';

import {
  BASE,
  FrameworkListSchema,
  FrameworkMutationSchema,
  OverviewSchema,
  RequirementListSchema,
  RequirementMutationSchema,
  RuleResultSchema,
  query,
} from '../../lib/complianceCompletionApi';

import type {
  Framework,
  Requirement,
} from '../../lib/complianceCompletionApi';

import CompletionForm from './CompletionForm';
import type { Field } from './CompletionForm';

import EvidencePanel from './EvidencePanel';

import {
  AccessUnavailable,
  FilterBar,
  Pager,
  Remote,
} from './CompletionShared';

import './completion.css';

const frameworkFields: Field[] = [
  {
    name: 'framework_name',
    label: 'Framework name',
    required: true,
    maxLength: 200,
  },
  {
    name: 'authority',
    label: 'Authority',
    maxLength: 200,
  },
  {
    name: 'description',
    label: 'Description',
    type: 'textarea',
    maxLength: 10000,
  },
];

const requirementFields: Field[] = [
  {
    name: 'requirement_title',
    label: 'Requirement title',
    required: true,
    maxLength: 200,
  },
  {
    name: 'description',
    label: 'Description',
    type: 'textarea',
    maxLength: 10000,
  },
  {
    name: 'frequency',
    label: 'Review frequency',
    maxLength: 50,
  },
  {
    name: 'next_due_date',
    label: 'Next review date',
    type: 'date',
  },
  {
    name: 'priority',
    label: 'Priority',
    type: 'select',
    required: true,
    options: [
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'critical', label: 'Critical' },
    ],
  },
];

type PageProps = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

function Overview() {
  const [revision, setRevision] = useState(0);

  return (
    <>
      <button
        type="button"
        className="secondary"
        onClick={() => setRevision((value) => value + 1)}
      >
        Refresh overview
      </button>

      <Remote
        key={revision}
        path={`${BASE}/overview`}
        schema={OverviewSchema}
      >
        {(data) => {
          const summary = data.assessment_summary;

          const cards = [
            ['Requirements', summary.requirements],
            ['Assessed', summary.assessed],
            ['Not assessed', summary.not_assessed],
            ['Compliant', summary.compliant],
            ['Partially compliant', summary.partially_compliant],
            ['Non-compliant', summary.non_compliant],
            ['Overdue reviews', summary.overdue_requirements],
            ['Upcoming reviews', summary.upcoming_requirements],
            ['Open corrective actions', data.open_actions],
            [
              'Internal average',
              summary.internal_average_score === null
                ? 'Not assessed'
                : `${summary.internal_average_score}%`,
            ],
          ];

          return (
            <>
              <div className="cx-stats">
                {cards.map(([label, value]) => (
                  <article
                    className="cx-card"
                    key={String(label)}
                  >
                    <p className="muted">{label}</p>
                    <strong className="cx-stat">
                      {value}
                    </strong>
                  </article>
                ))}
              </div>

              <p className="muted">
                Active frameworks only. As of{' '}
                {data.as_of_date} ({data.timezone}).
              </p>

              <p className="muted">{data.score_notice}</p>
            </>
          );
        }}
      </Remote>
    </>
  );
}

function Reminders() {
  const [revision, setRevision] = useState(0);

  function refresh() {
    setRevision((value) => value + 1);
  }

  return (
    <>
      <p className="muted">
        Reminders appear in the VISION-OS inbox.
        The database checks deadlines hourly using
        South African dates.
      </p>

      <Remote
        key={revision}
        path={`${BASE}/reminder-rule`}
        schema={RuleResultSchema}
      >
        {({ rule }) => (
          <CompletionForm
            title="Compliance reminders"
            path={`${BASE}/reminder-rule`}
            method="PUT"
            schema={RuleResultSchema}
            fixed={{
              expected_revision: rule?.revision ?? 0,
            }}
            initial={{
              reminder_days: rule?.reminder_days ?? 7,
              is_active: rule?.is_active ?? false,
            }}
            fields={[
              {
                name: 'reminder_days',
                label: 'Days before a deadline',
                type: 'number',
                required: true,
                min: 0,
                max: 30,
              },
              {
                name: 'is_active',
                label: 'Enable in-app reminders',
                type: 'boolean',
              },
            ]}
            onSaved={refresh}
            onReload={refresh}
          />
        )}
      </Remote>
    </>
  );
}

function Frameworks({
  onOpen,
  permissions,
}: {
  onOpen: (id: number) => void;
  permissions: string[];
}) {
  const [filters, setFilters] =
    useState<Record<string, string>>({});

  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  const [form, setForm] = useState<
    null | { kind: 'create' } | {
      kind: 'edit';
      framework: Framework;
    }
  >(null);

  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  function refresh() {
    setForm(null);
    setOffset(0);
    setRevision((value) => value + 1);
  }

  const path = query(`${BASE}/frameworks`, {
    ...filters,
    limit: 10,
    offset,
  });

  return (
    <>
      <div className="cx-heading">
        <h2>Frameworks</h2>

        <div className="cx-buttons">
          {canManage && (
            <button
              type="button"
              className="primary"
              onClick={() => setForm({ kind: 'create' })}
            >
              Create framework
            </button>
          )}

          <button
            type="button"
            className="secondary"
            onClick={refresh}
          >
            Refresh
          </button>
        </div>
      </div>

      {form && canManage && (
        <CompletionForm
          key={
            form.kind === 'create'
              ? 'create'
              : `edit:${form.framework.framework_id}:${form.framework.revision}`
          }
          title={
            form.kind === 'create'
              ? 'Create framework'
              : 'Edit framework'
          }
          path={
            form.kind === 'create'
              ? '/api/compliance/frameworks'
              : `${BASE}/frameworks/${form.framework.framework_id}`
          }
          method={form.kind === 'create' ? 'POST' : 'PATCH'}
          schema={FrameworkMutationSchema}
          initial={
            form.kind === 'edit'
              ? form.framework
              : {}
          }
          fixed={
            form.kind === 'edit'
              ? { expected_revision: form.framework.revision }
              : {}
          }
          fields={
            form.kind === 'create'
              ? frameworkFields
              : [
                  ...frameworkFields,
                  {
                    name: 'is_active',
                    label: 'Framework active',
                    type: 'boolean',
                  },
                ]
          }
          onSaved={refresh}
          onCancel={() => setForm(null)}
          onReload={refresh}
        />
      )}

      <FilterBar
        fields={[
          { name: 'q', label: 'Search framework name' },
          {
            name: 'active',
            label: 'Framework state',
            options: [
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Inactive' },
            ],
          },
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
        }}
      />

      <Remote
        key={revision}
        path={path}
        schema={FrameworkListSchema}
      >
        {(data) => (
          <>
            {!data.frameworks.length && (
              <section className="cx-panel">
                No frameworks match these filters.
              </section>
            )}

            <div className="cx-grid">
              {data.frameworks.map((framework) => (
                <article
                  key={framework.framework_id}
                  className="cx-card"
                >
                  <span className="badge">
                    {framework.is_active ? 'Active' : 'Inactive'}
                  </span>

                  <h3>{framework.framework_name}</h3>
                  <p className="muted">{framework.authority}</p>
                  <p>{framework.description}</p>

                  <div className="cx-buttons">
                    <button
                      type="button"
                      className="primary"
                      onClick={() =>
                        onOpen(framework.framework_id)
                      }
                    >
                      View requirements
                    </button>

                    {canManage && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() =>
                          setForm({
                            kind: 'edit',
                            framework,
                          })
                        }
                      >
                        Edit / change active state
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            <Pager
              pagination={data.pagination}
              onPage={setOffset}
            />
          </>
        )}
      </Remote>
    </>
  );
}

function FrameworkDetail({
  frameworkId,
  currentUserId,
  permissions,
  onBack,
}: {
  frameworkId: number;
  currentUserId: number;
  permissions: string[];
  onBack: () => void;
}) {
  const [filters, setFilters] =
    useState<Record<string, string>>({});

  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  const [form, setForm] = useState<
    null | { kind: 'create' } | {
      kind: 'edit';
      requirement: Requirement;
    }
  >(null);

  const [panel, setPanel] = useState<null | {
    kind: 'assessment' | 'evidence';
    requirement: Requirement;
  }>(null);

  const canManage = permissions.includes(
    'compliance.frameworks.manage',
  );

  const canReadChecks = permissions.includes(
    'compliance.checks.read',
  );

  const canReadEvidence = permissions.includes(
    'compliance.documents.read',
  );

  function refresh() {
    setForm(null);
    setPanel(null);
    setOffset(0);
    setRevision((value) => value + 1);
  }

  const path = query(`${BASE}/requirements`, {
    ...filters,
    framework_id: frameworkId,
    limit: 10,
    offset,
  });

  return (
    <>
      <div className="cx-buttons">
        <button
          type="button"
          className="secondary"
          onClick={onBack}
        >
          Back to frameworks
        </button>

        <button
          type="button"
          className="secondary"
          onClick={refresh}
        >
          Refresh framework
        </button>
      </div>

      <FilterBar
        fields={[
          { name: 'q', label: 'Search requirements' },
          {
            name: 'priority',
            label: 'Priority',
            options: [
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
              { value: 'critical', label: 'Critical' },
            ],
          },
          {
            name: 'due',
            label: 'Review date',
            options: [
              { value: 'overdue', label: 'Overdue' },
              { value: 'upcoming', label: 'Next 7 days' },
              { value: 'undated', label: 'No date' },
            ],
          },
        ]}
        onApply={(values) => {
          setFilters(values);
          setOffset(0);
          setPanel(null);
          setForm(null);
        }}
      />

      <Remote
        key={revision}
        path={path}
        schema={RequirementListSchema}
      >
        {(data) => (
          <>
            <div className="cx-heading">
              <div>
                <h2>{data.framework.framework_name}</h2>
                <p className="muted">
                  {data.framework.is_active
                    ? 'Active framework'
                    : 'Inactive framework — historical records remain readable'}
                </p>
              </div>

              {canManage && data.framework.is_active && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => setForm({ kind: 'create' })}
                >
                  Add requirement
                </button>
              )}
            </div>

            {form &&
              canManage &&
              data.framework.is_active && (
                <CompletionForm
                  key={
                    form.kind === 'create'
                      ? 'create'
                      : `edit:${form.requirement.requirement_id}:${form.requirement.revision}`
                  }
                  title={
                    form.kind === 'create'
                      ? 'Add requirement'
                      : 'Edit requirement'
                  }
                  path={
                    form.kind === 'create'
                      ? `/api/compliance/frameworks/${frameworkId}/requirements`
                      : `${BASE}/requirements/${form.requirement.requirement_id}`
                  }
                  method={
                    form.kind === 'create'
                      ? 'POST'
                      : 'PATCH'
                  }
                  schema={RequirementMutationSchema}
                  fields={requirementFields}
                  initial={
                    form.kind === 'create'
                      ? { priority: 'medium' }
                      : {
                          requirement_title:
                            form.requirement.requirement_title,
                          description:
                            form.requirement.description,
                          frequency:
                            form.requirement.frequency,
                          next_due_date:
                            form.requirement.next_due_date,
                          priority:
                            form.requirement.priority,
                        }
                  }
                  fixed={
                    form.kind === 'edit'
                      ? {
                          expected_revision:
                            form.requirement.revision,
                        }
                      : {}
                  }
                  onSaved={refresh}
                  onCancel={() => setForm(null)}
                  onReload={refresh}
                />
              )}

            {!data.requirements.length && (
              <section className="cx-panel">
                No requirements match these filters.
              </section>
            )}

            {data.requirements.map((requirement) => (
              <article
                key={requirement.requirement_id}
                className="cx-card"
              >
                <div className="cx-heading">
                  <h3>{requirement.requirement_title}</h3>
                  <span className="badge">
                    {requirement.priority}
                  </span>
                </div>

                <p>{requirement.description}</p>

                <p className="muted">
                  Requirement #{requirement.requirement_id}
                  {' '}· Next review:{' '}
                  {requirement.next_due_date ?? 'Not set'}
                  {' '}· Frequency:{' '}
                  {requirement.frequency ?? 'Not set'}
                </p>

                <p>
                  Latest assessment:{' '}
                  {requirement.latest_status
                    ? requirement.latest_status.replaceAll('_', ' ')
                    : 'Not assessed'}

                  {requirement.latest_score !== null
                    ? ` (${requirement.latest_score}%)`
                    : ''}
                </p>

                <div className="cx-buttons">
                  {canManage && data.framework.is_active && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setForm({
                          kind: 'edit',
                          requirement,
                        })
                      }
                    >
                      Edit requirement
                    </button>
                  )}

                  {canReadChecks && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setPanel({
                          kind: 'assessment',
                          requirement,
                        })
                      }
                    >
                      Assessments / corrective actions
                    </button>
                  )}

                  {canReadEvidence && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        setPanel({
                          kind: 'evidence',
                          requirement,
                        })
                      }
                    >
                      Evidence
                    </button>
                  )}
                </div>
              </article>
            ))}

            <Pager
              pagination={data.pagination}
              onPage={(next) => {
                setPanel(null);
                setForm(null);
                setOffset(next);
              }}
            />

            {panel?.kind === 'assessment' && canReadChecks && (
              <AssessmentPanel
                key={panel.requirement.requirement_id}
                requirementId={
                  panel.requirement.requirement_id
                }
                requirementTitle={
                  panel.requirement.requirement_title
                }
                permissions={permissions}
                frameworkActive={data.framework.is_active}
                onClose={refresh}
              />
            )}

            {panel?.kind === 'evidence' && canReadEvidence && (
              <EvidencePanel
                key={panel.requirement.requirement_id}
                requirementId={
                  panel.requirement.requirement_id
                }
                requirementTitle={
                  panel.requirement.requirement_title
                }
                currentUserId={currentUserId}
                permissions={permissions}
                frameworkActive={data.framework.is_active}
                onClose={() => setPanel(null)}
              />
            )}
          </>
        )}
      </Remote>
    </>
  );
}

export default function ComplianceWorkspacePage({
  businessId,
  currentUserId,
  permissions,
}: PageProps) {
  const [tab, setTab] = useState<
    'overview' | 'frameworks' | 'reminders'
  >('overview');

  const [frameworkId, setFrameworkId] =
    useState<number | null>(null);

  const canRead = permissions.includes(
    'compliance.frameworks.read',
  );

  const canManageReminders = permissions.includes(
    'compliance.reminders.manage',
  );

  if (!canRead) return <AccessUnavailable />;

  return (
    <div className="cx" key={businessId}>
      <p className="eyebrow">THE NERVE</p>
      <h1>Compliance & governance</h1>

      <nav className="cx-tabs" aria-label="Compliance sections">
        {(['overview', 'frameworks'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={
              tab === value
                ? 'nav-button selected'
                : 'nav-button'
            }
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
          >
            {value === 'overview' ? 'Overview' : 'Frameworks'}
          </button>
        ))}

        {canManageReminders && (
          <button
            type="button"
            className={
              tab === 'reminders'
                ? 'nav-button selected'
                : 'nav-button'
            }
            aria-pressed={tab === 'reminders'}
            onClick={() => setTab('reminders')}
          >
            Reminder settings
          </button>
        )}
      </nav>

      {tab === 'overview' && <Overview />}

      {tab === 'frameworks' && (
        frameworkId === null ? (
          <Frameworks
            permissions={permissions}
            onOpen={setFrameworkId}
          />
        ) : (
          <FrameworkDetail
            key={frameworkId}
            frameworkId={frameworkId}
            currentUserId={currentUserId}
            permissions={permissions}
            onBack={() => setFrameworkId(null)}
          />
        )
      )}

      {tab === 'reminders' && canManageReminders && (
        <Reminders />
      )}
    </div>
  );
}