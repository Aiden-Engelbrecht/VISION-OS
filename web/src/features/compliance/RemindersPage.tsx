import { useEffect, useState } from 'react';

import {
  BASE,
  RuleResultSchema,
  messageOf,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Rule,
} from '../../lib/complianceCompletionApi';

import { Panel } from '../../components/ui/Panel';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { EmptyState } from '../../components/ui/EmptyState';

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; rule: Rule | null };

export function RemindersPage({
  permissions,
}: {
  permissions: string[];
}) {
  const canManage = permissions.includes(
    'compliance.reminders.manage',
  );

  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const [days, setDays] = useState(7);
  const [active, setActive] = useState(false);

  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    send(`${BASE}/reminder-rule`, RuleResultSchema, {
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;

        setState({ kind: 'ready', rule: data.rule });

        if (data.rule) {
          setDays(data.rule.reminder_days);
          setActive(data.rule.is_active);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          message: messageOf(error),
        });
      });

    return () => controller.abort();
  }, [attempt]);

  async function save() {
    if (!canManage || busy) return;

    setBusy(true);
    setSaveError('');
    setSaveNotice('');

    const currentRevision =
      state.kind === 'ready' && state.rule
        ? state.rule.revision
        : 0;

    try {
      const result = await send(
        `${BASE}/reminder-rule`,
        RuleResultSchema,
        {
          method: 'PUT',
          body: {
            expected_revision: currentRevision,
            reminder_days: days,
            is_active: active,
          },
        },
      );

      setState({ kind: 'ready', rule: result.rule });
      setSaveNotice('Reminder settings saved.');

      if (result.rule) {
        setDays(result.rule.reminder_days);
        setActive(result.rule.is_active);
      }
    } catch (error) {
      setSaveError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) {
    return (
      <Panel>
        <EmptyState
          title="Access unavailable"
          description="You do not have permission to manage reminders."
        />
      </Panel>
    );
  }

  if (state.kind === 'loading') {
    return (
      <Panel title="Reminder settings">
        <p className="compliance__body-text">Loading…</p>
      </Panel>
    );
  }

  if (state.kind === 'error') {
    return (
      <Panel>
        <EmptyState
          title="Could not load reminder settings"
          description={state.message}
          action={
            <Button
              variant="secondary"
              onClick={() => setAttempt((v) => v + 1)}
            >
              Try again
            </Button>
          }
        />
      </Panel>
    );
  }

  return (
    <Panel
      title="Reminder settings"
      subtitle="In-app reminders appear for upcoming, due, and overdue deadlines."
    >
      <div className="compliance__form-stack">
        <Field
          label="Days before a deadline"
          htmlFor="reminder-days"
          hint="Between 0 and 30 days."
        >
          <Input
            id="reminder-days"
            type="number"
            min={0}
            max={30}
            value={days}
            onChange={(event) =>
              setDays(Number(event.target.value))
            }
          />
        </Field>

        <label className="compliance__checkbox">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          <span>Enable in-app reminders</span>
        </label>

        {saveError && (
          <p className="compliance__error" role="alert">
            {saveError}
          </p>
        )}

        {saveNotice && (
          <p className="compliance__success" role="status">
            {saveNotice}
          </p>
        )}

        <div className="compliance__form-actions">
          <Button
            variant="primary"
            onClick={() => void save()}
            loading={busy}
          >
            Save
          </Button>
        </div>
      </div>
    </Panel>
  );
}