import {
  useEffect,
  useRef,
  useState,
  type SubmitEventHandler,
} from 'react';
import {
  ComplianceApiError,
  complianceErrorMessage,
} from '../../lib/complianceApi';
import {
  getAssessmentHistory,
  recordAssessment,
  type AssessmentHistory,
  type AssessmentStatus,
} from '../../lib/complianceChecksApi';
import CorrectiveActionForm from './CorrectiveActionForm';

const statusLabels: Record<AssessmentStatus, string> = {
  compliant: 'Compliant',
  partially_compliant: 'Partially compliant',
  non_compliant: 'Non-compliant',
};

function formatTime(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString();
}

function AssessmentForm({
  requirementId,
  onSaved,
  onCancel,
}: {
  requirementId: number;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const submitting = useRef(false);

  const submit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    if (submitting.current || blocked) return;

    const form = new FormData(event.currentTarget);
    const status = String(form.get('compliance_status') ?? '');
    const findings = String(form.get('findings') ?? '').trim();

    if (
      ![
        'compliant',
        'partially_compliant',
        'non_compliant',
      ].includes(status)
    ) {
      setError('Select an assessment status.');
      return;
    }

    if (!findings || findings.length > 10000) {
      setError('Findings must contain 1 to 10000 characters.');
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      await recordAssessment(requirementId, {
        compliance_status: status as AssessmentStatus,
        findings,
      });

      onSaved();
    } catch (error) {
      setError(complianceErrorMessage(error));

      // An uncertain save must not be blindly repeated.
      // Access errors also require refreshing the current context.
      setBlocked(
        !(error instanceof ComplianceApiError) ||
          error.status !== 400,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="co-assessment-form" onSubmit={submit}>
      <h3>Record a manual assessment</h3>

      <p className="co-assessment-help">
        Record your assessment of this requirement and explain your
        findings. Each save adds a new history record.
      </p>

      <fieldset className="co-fields" disabled={busy || blocked}>
        <label>
          Assessment status *
          <select name="compliance_status" defaultValue="" required>
            <option value="" disabled>
              Select a status
            </option>
            <option value="compliant">Compliant</option>
            <option value="partially_compliant">
              Partially compliant
            </option>
            <option value="non_compliant">Non-compliant</option>
          </select>
        </label>

        <label>
          Findings *
          <textarea
            name="findings"
            rows={5}
            required
            maxLength={10000}
            placeholder="Explain what was reviewed and what was found."
          />
        </label>

        <button className="co-primary" type="submit">
          {busy ? 'Saving assessment…' : 'Save assessment'}
        </button>
      </fieldset>

      {error && (
        <p className="co-error" role="alert">
          {error}
        </p>
      )}

      <button
        className="co-assessment-cancel"
        type="button"
        disabled={busy}
        onClick={onCancel}
      >
        {blocked ? 'Close form' : 'Cancel'}
      </button>
    </form>
  );
}

type HistoryState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; data: AssessmentHistory };

function History({
  requirementId,
  offset,
  canRun,
  canCreateActions,
  frameworkActive,
  onPage,
  onRefresh,
  onSaved,
}: {
  requirementId: number;
  offset: number;
  canRun: boolean;
  canCreateActions: boolean;
  frameworkActive: boolean;
  onPage: (offset: number) => void;
  onRefresh: () => void;
  onSaved: () => void;
}) {
  const [state, setState] = useState<HistoryState>({
    kind: 'loading',
  });
  const [adding, setAdding] = useState(false);
  const [creatingCheckId, setCreatingCheckId] = useState<number | null>(
    null,
  );
  const [actionNotice, setActionNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    getAssessmentHistory(requirementId, offset, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            message: complianceErrorMessage(error),
          });
        }
      });

    return () => controller.abort();
  }, [requirementId, offset]);

  if (state.kind === 'loading') {
    return <p role="status">Loading assessment history…</p>;
  }

  if (state.kind === 'error') {
    return (
      <>
        <p className="co-error" role="alert">{state.message}</p>
        <button type="button" onClick={onRefresh}>
          Retry history
        </button>
      </>
    );
  }

  const { checks, pagination } = state.data;

  const latest =
    offset === 0 && checks.length > 0 ? checks[0] : null;

  return (
    <>
      {pagination.total === 0 && (
        <p className="co-notice">
          Not assessed — no assessment has been recorded.
        </p>
      )}

      {latest && (
        <p className="co-notice">
          <strong>Latest recorded assessment:</strong>{' '}
          {statusLabels[latest.compliance_status]}
          {' · '}
          Internal score: {latest.compliance_score}/100
        </p>
      )}

      {!frameworkActive && (
        <p className="co-notice">
          This framework is inactive. History remains available,
          but new assessments cannot be recorded.
        </p>
      )}

      {!adding && creatingCheckId === null && (
        <div className="co-actions co-assessment-actions">
          <button type="button" onClick={onRefresh}>
            Refresh history
          </button>

          {canRun && frameworkActive && (
            <button
              type="button"
              className="co-primary"
              onClick={() => setAdding(true)}
            >
              Record assessment
            </button>
          )}
        </div>
      )}

      {adding && canRun && frameworkActive && (
        <AssessmentForm
          requirementId={requirementId}
          onCancel={() => setAdding(false)}
          onSaved={onSaved}
        />
      )}

      {actionNotice && (
        <p className="co-success" role="status">
          {actionNotice}
        </p>
      )}

      <h3>Assessment history ({pagination.total})</h3>

      {checks.length === 0 && pagination.total > 0 && (
        <p>No assessments on this page. Return to the previous page.</p>
      )}

      <div className="co-history">
        {checks.map((check) => (
          <article className="co-history-item" key={check.check_id}>
            <div className="co-card-top">
              <strong>
                {statusLabels[check.compliance_status]}
              </strong>
              <span className="co-badge">
                Internal score: {check.compliance_score}/100
              </span>
            </div>

            <p className="co-assessment-help">
              <time dateTime={check.performed_at}>
                {formatTime(check.performed_at)}
              </time>
              {' · '}
              Assessor user #{check.performed_by}
              {' · '}
              Assessment #{check.check_id}
            </p>

            <p className="co-full-description">{check.findings}</p>
            {canCreateActions &&
              frameworkActive &&
              !adding &&
              creatingCheckId === null &&
              (
                check.compliance_status === 'partially_compliant' ||
                check.compliance_status === 'non_compliant'
              ) && (
                <button
                  type="button"
                  className="ca-create-button"
                  onClick={() => {
                    setActionNotice('');
                    setCreatingCheckId(check.check_id);
                  }}
                >
                  Create corrective action
                </button>
              )}

            {canCreateActions &&
              frameworkActive &&
              creatingCheckId === check.check_id && (
                <CorrectiveActionForm
                  checkId={check.check_id}
                  onCancel={() => setCreatingCheckId(null)}
                  onSaved={(actionId) => {
                    setCreatingCheckId(null);
                    setActionNotice(
                      `Corrective action #${actionId} created. Open Corrective Actions in the navigation to view it.`,
                    );
                  }}
                />
              )}
          </article>
        ))}
      </div>

      {!adding && creatingCheckId === null && (
        <div className="co-pagination">
          <span>
            {pagination.total === 0 || offset >= pagination.total
              ? 0
              : offset + 1}
            –
            {Math.min(offset + pagination.limit, pagination.total)}
            {' of '}
            {pagination.total}
          </span>

          <div className="co-actions">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => onPage(Math.max(0, offset - 10))}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + 10 >= pagination.total}
              onClick={() => onPage(offset + 10)}
            >
              Next
            </button>
          </div>
        </div>
      )}

      <p className="co-assessment-help">
        Scores represent manual VISION-OS assessments: compliant
        100, partially compliant 50, non-compliant 0. They are
        internal indicators, not certification scores.
        Times are shown in your browser’s local time zone.
      </p>
    </>
  );
}

export default function AssessmentPanel({
  requirementId,
  requirementTitle,
  permissions,
  frameworkActive,
  onClose,
}: {
  requirementId: number;
  requirementTitle: string;
  permissions: string[];
  frameworkActive: boolean;
  onClose: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');

  const canRead = permissions.includes('compliance.checks.read');
  const canRun = permissions.includes('compliance.checks.run');
  const canCreateActions =
    permissions.includes('corrective_actions.manage') &&
    permissions.includes('users.read');

  function refresh() {
    setNotice('');
    setOffset(0);
    setRevision((value) => value + 1);
  }

  return (
    <section className="co-panel" aria-label="Requirement assessments">
      <div className="co-toolbar">
        <h2>Assessments: {requirementTitle}</h2>
        <button type="button" onClick={onClose}>
          Close assessments
        </button>
      </div>

      {notice && (
        <p className="co-success" role="status">{notice}</p>
      )}

      {!canRead ? (
        <p className="co-error" role="alert">
          You do not have permission to read assessments.
        </p>
      ) : (
        <History
          key={`${requirementId}:${offset}:${revision}`}
          requirementId={requirementId}
          offset={offset}
          canRun={canRun}
          canCreateActions={canCreateActions}
          frameworkActive={frameworkActive}
          onRefresh={refresh}
          onPage={(nextOffset) => {
            setNotice('');
            setOffset(nextOffset);
          }}
          onSaved={() => {
            setNotice('Assessment recorded successfully.');
            setOffset(0);
            setRevision((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}