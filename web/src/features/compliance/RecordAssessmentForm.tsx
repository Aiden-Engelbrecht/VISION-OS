import {
  useRef,
  useState,
  type SubmitEventHandler,
} from 'react';

import {
  ComplianceApiError,
  complianceErrorMessage,
} from '../../lib/complianceApi';

import {
  recordAssessment,
  type AssessmentStatus,
} from '../../lib/complianceChecksApi';

import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Select } from '../../components/ui/Select';
import { Textarea } from '../../components/ui/Textarea';

const STATUS_OPTIONS: Array<{
  value: AssessmentStatus;
  label: string;
}> = [
  { value: 'compliant', label: 'Compliant' },
  {
    value: 'partially_compliant',
    label: 'Partially compliant',
  },
  { value: 'non_compliant', label: 'Non-compliant' },
];

export function RecordAssessmentForm({
  requirementId,
  onSaved,
  onCancel,
}: {
  requirementId: number;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [status, setStatus] = useState<AssessmentStatus | ''>('');
  const [findings, setFindings] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const submitting = useRef(false);

  const submit: SubmitEventHandler<HTMLFormElement> = async (
    event,
  ) => {
    event.preventDefault();

    if (submitting.current || blocked) return;

    if (!status) {
      setError('Select an assessment status.');
      return;
    }

    const trimmedFindings = findings.trim();

    if (
      !trimmedFindings ||
      trimmedFindings.length > 10000
    ) {
      setError(
        'Findings must contain 1 to 10,000 characters.',
      );
      return;
    }

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      await recordAssessment(requirementId, {
        compliance_status: status,
        findings: trimmedFindings,
      });

      onSaved();
    } catch (caught: unknown) {
      setError(complianceErrorMessage(caught));

      // A validation error can be corrected in this form.
      // Other errors may have happened after the server saved,
      // so block another write until the history is refreshed.
      setBlocked(
        !(
          caught instanceof ComplianceApiError &&
          caught.status === 400
        ),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="assessments__form" onSubmit={submit}>
      <header className="assessments__form-head">
        <span className="kicker">New assessment</span>
      </header>

      <Field
        label="Assessment status"
        htmlFor="assessment-status"
      >
        <Select
          id="assessment-status"
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as AssessmentStatus | '')
          }
          disabled={busy || blocked}
          required
        >
          <option value="" disabled>
            Select a status
          </option>

          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="Findings"
        htmlFor="assessment-findings"
        hint="Explain what was reviewed and what was found. 1–10,000 characters."
      >
        <Textarea
          id="assessment-findings"
          value={findings}
          onChange={(event) => setFindings(event.target.value)}
          rows={5}
          maxLength={10000}
          placeholder="Explain what was reviewed and what was found."
          disabled={busy || blocked}
          required
        />
      </Field>

      {error && (
        <p className="assessments__error" role="alert">
          {error}
        </p>
      )}

      {blocked && (
        <p className="assessments__notice">
          Close this form and refresh the history before trying
          again. A failed response does not always mean nothing was
          saved.
        </p>
      )}

      <div className="assessments__form-actions">
        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={blocked}
        >
          Save assessment
        </Button>

        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}