import { useState } from 'react';

import CorrectiveActionForm from
  '../compliance/CorrectiveActionForm';

import { AssessmentHistory } from './AssessmentHistory';
import { RecordAssessmentForm } from './RecordAssessmentForm';

import './compliance.css';

export function AssessmentSection({
  requirementId,
  permissions,
  frameworkActive,
  onChanged,
}: {
  requirementId: number;
  permissions: string[];
  frameworkActive: boolean;
  onChanged?: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [recording, setRecording] = useState(false);
  const [creatingActionFor, setCreatingActionFor] = useState<
    number | null
  >(null);
  const [notice, setNotice] = useState('');

  const canRead = permissions.includes('compliance.checks.read');
  const canRun = permissions.includes('compliance.checks.run');

  const canCreateActions =
    permissions.includes('corrective_actions.manage') &&
    permissions.includes('users.read');

  if (!canRead) {
    return (
      <p className="assessments__error" role="alert">
        You do not have permission to read assessments.
      </p>
    );
  }

  function refresh() {
    setNotice('');
    setOffset(0);
    setRevision((value) => value + 1);
    onChanged?.();
  }

  return (
    <section className="assessments" aria-label="Assessments">
      {notice && (
        <p className="assessments__success" role="status">
          {notice}
        </p>
      )}

      {recording && canRun && frameworkActive ? (
        <RecordAssessmentForm
          requirementId={requirementId}
          onCancel={() => setRecording(false)}
          onSaved={() => {
            setRecording(false);
            setNotice('Assessment recorded successfully.');
            setOffset(0);
            setRevision((value) => value + 1);
            onChanged?.();
          }}
        />
      ) : creatingActionFor !== null && canCreateActions ? (
        <div className="assessments__form">
          <header className="assessments__form-head">
            <span className="kicker">New corrective action</span>
          </header>

          <CorrectiveActionForm
            checkId={creatingActionFor}
            onCancel={() => setCreatingActionFor(null)}
            onSaved={(actionId) => {
              setCreatingActionFor(null);
              setNotice(
                `Corrective action #${actionId} created. Open Corrective Actions in the navigation to view it.`,
              );
              onChanged?.();
            }}
          />
        </div>
      ) : (
        <AssessmentHistory
          key={`${requirementId}:${offset}:${revision}`}
          requirementId={requirementId}
          offset={offset}
          onPage={(nextOffset) => {
            setNotice('');
            setOffset(nextOffset);
          }}
          onRefresh={refresh}
          onRecordRequest={() => {
            setNotice('');
            setRecording(true);
          }}
          canRecord={canRun}
          frameworkActive={frameworkActive}
          onCreateAction={(checkId) => {
            setNotice('');
            setCreatingActionFor(checkId);
          }}
          canCreateActions={canCreateActions}
        />
      )}
    </section>
  );
}