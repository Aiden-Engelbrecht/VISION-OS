import {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  NerveApiError,
  nerveConfiguredSchema,
  nerveConversationsSchema,
  nerveCreatedSchema,
  nerveDatasetSchema,
  nerveDate,
  nerveDeletedSchema,
  nerveLabels,
  nerveMessagesSchema,
  nervePulseSchema,
  nerveRequest,
  nerveSentSchema,
  nerveSettingsSchema,
  nerveText,
} from '../../lib/nerveApi';

import type {
  NerveAnswer,
  NerveChatInput,
  NerveKind,
} from '../../lib/nerveApi';

import { useNerveQuery } from './useNerveQuery';
import './nerve.css';

type Props = {
  businessId: number;
  currentUserId: number;
  permissions: string[];
};

function Failure({
  error,
}: {
  error?: Error | null;
}) {
  if (!error) return null;

  return (
    <div className="nv-error" role="alert">
      <p>{error.message}</p>

      {error instanceof NerveApiError &&
        error.status === 401 && (
          <p>Sign out, then sign in again.</p>
        )}

      {error instanceof NerveApiError &&
        error.status === 403 && (
          <p>
            Access may have changed. Return to the workspace
            or start a new conversation if your permissions allow it.
          </p>
        )}
    </div>
  );
}

function Loading() {
  return <p role="status">Loading…</p>;
}

function Pager({
  offset,
  limit,
  total,
  disabled = false,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  disabled?: boolean;
  onChange: (offset: number) => void;
}) {
  return (
    <div className="nv-pagination">
      <span className="muted">
        {total === 0
          ? 'No records'
          : `${offset + 1}–${Math.min(offset + limit, total)} of ${total}`}
      </span>

      <div className="nv-buttons">
        <button
          type="button"
          className="secondary"
          disabled={disabled || offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
        >
          Previous
        </button>

        <button
          type="button"
          className="secondary"
          disabled={disabled || offset + limit >= total}
          onClick={() => onChange(offset + limit)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function Fields({
  record,
}: {
  record: Record<string, unknown>;
}) {
  return (
    <dl className="nv-fields">
      {Object.entries(record).map(([key, value]) => (
        <div key={key}>
          <dt>{key.replaceAll('_', ' ')}</dt>
          <dd>{nerveText(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Answer({
  result,
}: {
  result: NerveAnswer;
}) {
  return (
    <div className="nv-answer">
      <p className="nv-prose">{result.answer}</p>

      {result.recommendations.length > 0 && (
        <div>
          <h4>Suggested next steps</h4>

          <ol className="nv-recommendations">
            {result.recommendations.map((item, index) => (
              <li key={`${index}:${item.title}`}>
                <strong>{item.title}</strong>
                <p>{item.reason}</p>

                {item.source_ids.length > 0 && (
                  <small className="muted">
                    Sources: {item.source_ids.join(', ')}
                  </small>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {result.limitations.length > 0 && (
        <div className="nv-note">
          <strong>Coverage and limitations</strong>
          <ul>
            {result.limitations.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="muted nv-small">
        Context as of {nerveDate(result.as_of)}.
        {' '}Answer generated {nerveDate(result.generated_at)}.
        {' '}Check the cited records before acting.
      </p>

      <details>
        <summary>
          Supporting sources ({result.sources.length})
        </summary>

        {result.sources.length === 0 && (
          <p>No record sources were attached to this answer.</p>
        )}

        {result.sources.map((source, index) => (
          <details
            className="nv-source"
            key={`${String(source.source_id)}:${index}`}
          >
            <summary>
              {String(source.source_id ?? `Source ${index + 1}`)}
            </summary>
            <Fields record={source} />
          </details>
        ))}
      </details>

      <details>
        <summary>Data coverage</summary>
        <Fields record={result.coverage} />
      </details>
    </div>
  );
}

function Sources({
  kind,
  onClose,
}: {
  kind: NerveKind;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [offset, setOffset] = useState(0);

  const query = new URLSearchParams({
    kind,
    q: applied,
    offset: String(offset),
  });

  const records = useNerveQuery(
    `/sources?${query.toString()}`,
    nerveDatasetSchema,
  );

  return (
    <section className="nv-card">
      <div className="nv-heading">
        <h3>{nerveLabels[kind]} — source records</h3>

        <button
          type="button"
          className="secondary"
          onClick={onClose}
        >
          Close records
        </button>
      </div>

      <form
        className="nv-search"
        onSubmit={(event) => {
          event.preventDefault();
          setOffset(0);
          setApplied(search.trim());
          records.reload();
        }}
      >
        <label>
          Search recorded text
          <input
            value={search}
            maxLength={200}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <button type="submit" className="primary">
          Search
        </button>
      </form>

      {records.loading && <Loading />}
      <Failure error={records.error} />

      {records.error && (
        <button
          type="button"
          className="secondary"
          onClick={records.reload}
        >
          Try again
        </button>
      )}

      {records.data && (
        <>
          <p className="muted">
            Scope: {records.data.scope.replaceAll('_', ' ')}.
            {' '}As of {nerveDate(records.data.as_of)}.
          </p>

          {records.data.records.length === 0 && (
            <p>No matching records on this page.</p>
          )}

          {records.data.records.map((record, index) => (
            <details
              className="nv-source"
              key={`${String(record.source_id)}:${index}`}
            >
              <summary>
                {String(
                  record.task_title ??
                  record.requirement_title ??
                  record.action_title ??
                  record.project_name ??
                  record.customer_name ??
                  record.reference ??
                  record.source_id ??
                  `Record ${index + 1}`,
                )}
              </summary>

              <Fields record={record} />
            </details>
          ))}

          <div className="nv-pagination">
            <button
              type="button"
              className="secondary"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 10))}
            >
              Previous
            </button>

            <span className="muted">
              Page {Math.floor(offset / 10) + 1}
            </span>

            <button
              type="button"
              className="secondary"
              disabled={!records.data.has_more}
              onClick={() => setOffset(offset + 10)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Pulse() {
  const pulse = useNerveQuery('/pulse', nervePulseSchema);
  const [source, setSource] = useState<NerveKind | null>(null);

  const signalLabels: Record<string, string> = {
    overdue: 'Overdue',
    due_next_14_days: 'Due in the next 14 days',
    non_compliant: 'Recorded non-compliance',
    partially_compliant: 'Recorded partial compliance',
    unassessed: 'Active requirements not assessed',
    missing_evidence: 'Active requirements missing evidence',
  };

  return (
    <div className="nv-stack">
      <div className="nv-heading">
        <div>
          <h2>Business pulse</h2>
          <p className="muted">
            Recorded business information. Refreshing does not use AI.
          </p>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={pulse.reload}
          disabled={pulse.loading}
        >
          Refresh pulse
        </button>
      </div>

      {pulse.loading && <Loading />}
      <Failure error={pulse.error} />

      {pulse.data && (
        <>
          <p className="muted nv-small">
            {pulse.data.business_name}
            {' · '}
            Updated {nerveDate(pulse.data.as_of)}
          </p>

          <section className="nv-card">
            <h3>Needs attention</h3>

            {pulse.data.signals.length === 0 ? (
              <p>
                No attention signals were returned for your accessible
                records. This is not a certification of compliance.
              </p>
            ) : (
              <ul className="nv-signals">
                {pulse.data.signals.map((signal) => (
                  <li key={`${signal.kind}:${signal.code}`}>
                    <div>
                      <span className={`nv-badge ${signal.severity}`}>
                        {signal.severity}
                      </span>
                      <strong>
                        {signal.count} — {signalLabels[signal.code] ?? signal.code}
                      </strong>
                      <span className="muted">
                        {nerveLabels[signal.kind]}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setSource(signal.kind)}
                    >
                      View records
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="nv-grid">
            {Object.values(pulse.data.modules).map((module) => (
              <section className="nv-card" key={module.kind}>
                <h3>{nerveLabels[module.kind]}</h3>

                <p className="nv-number">
                  {nerveText(module.summary.total)}
                </p>

                <p className="muted">
                  Records in your authorised scope
                </p>

                <p>
                  Overdue: {nerveText(module.summary.overdue)}
                </p>

                <button
                  type="button"
                  className="secondary"
                  onClick={() => setSource(module.kind)}
                >
                  View records
                </button>

                <details>
                  <summary>Summary details</summary>
                  <Fields record={module.summary} />
                </details>
              </section>
            ))}
          </div>

          <details className="nv-card">
            <summary>What this pulse covers</summary>
            <Fields record={pulse.data.coverage} />
          </details>
        </>
      )}

      {source && (
        <Sources
          key={source}
          kind={source}
          onClose={() => setSource(null)}
        />
      )}
    </div>
  );
}

function ChatThread({
  id,
  title,
  enabled,
  canBrief,
  onBack,
  onDeleted,
}: {
  id: string;
  title: string;
  enabled: boolean;
  canBrief: boolean;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const [retryInput, setRetryInput] =
    useState<NerveChatInput | null>(null);

  const [latest, setLatest] = useState<{
    requestId: string;
    result: NerveAnswer;
  } | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now, setNow] = useState(0);
  const locked = useRef(false);

  const history = useNerveQuery(
    `/conversations/${id}/messages?offset=${offset}`,
    nerveMessagesSchema,
  );

  useEffect(() => {
    const updateNow = () => {
        setNow(Date.now());
    };

    updateNow();

    const timer = window.setInterval(updateNow, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!busy) return;

    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);

    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [busy]);

  const retryAt = error instanceof NerveApiError
    ? error.retryAt
    : null;

  const waitSeconds = retryAt
    ? Math.max(0, Math.ceil((retryAt - now) / 1000))
    : 0;

  const accessBlocked = history.error instanceof NerveApiError &&
    [401, 403, 404].includes(history.error.status);

  const unavailable =
    busy ||
    !enabled ||
    waitSeconds > 0 ||
    accessBlocked ||
    history.data === null;

  async function send(input: NerveChatInput) {
    if (locked.current || unavailable) return;

    locked.current = true;
    setBusy(true);
    setError(null);
    setRetryInput(input);

    try {
      const saved = await nerveRequest(
        `/conversations/${id}/messages`,
        nerveSentSchema,
        {
          method: 'POST',
          body: input,
        },
      );

      setLatest({
        requestId: saved.request_id,
        result: saved.result,
      });

      setRetryInput(null);
      setMessage('');
      history.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error('Could not complete the request.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function deleteConversation() {
    if (locked.current) return;

    locked.current = true;
    setBusy(true);
    setError(null);

    try {
      await nerveRequest(
        `/conversations/${id}`,
        nerveDeletedSchema,
        { method: 'DELETE' },
      );

      onDeleted();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error('Could not delete the conversation.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const latestInHistory = latest &&
    history.data?.messages.some(
      (item) =>
        item.request_id === latest.requestId &&
        item.state === 'completed',
    );

  return (
    <div className="nv-stack">
      <div className="nv-heading">
        <div>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onBack}
          >
            Back to conversations
          </button>

          <h2 className="nv-thread-title">{title}</h2>
        </div>

        <div className="nv-buttons">
          <button
            type="button"
            className="secondary"
            disabled={busy || history.loading}
            onClick={history.reload}
          >
            Check saved history
          </button>

          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete conversation
          </button>
        </div>
      </div>

      {confirmDelete && (
        <section className="nv-note">
          <h3>Delete this conversation?</h3>
          <p>
            Its saved exchanges will also be deleted.
            This does not reset usage limits.
          </p>

          <div className="nv-buttons">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void deleteConversation()}
            >
              Confirm deletion
            </button>

            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {history.loading && <Loading />}
      <Failure error={history.error} />

      {history.data && (
        <>
          {history.data.messages.length === 0 && (
            <section className="nv-card">
              <h3>Start with a business question</h3>
              <p>
                For example: “What compliance and overdue work
                needs attention?”
              </p>
            </section>
          )}

          {history.data.messages.map((item) => {
            const leaseActive =
              item.state === 'pending' &&
              Date.parse(item.lease_until) > now;

            return (
              <article
                className="nv-card"
                key={item.ai_interaction_id}
              >
                <p className="eyebrow">
                  {item.interaction_type === 'briefing'
                    ? 'Business briefing'
                    : 'Your question'}
                  {' · '}
                  {nerveDate(item.created_at)}
                </p>

                <p className="nv-prose">{item.prompt_summary}</p>

                {item.state === 'completed' && item.result ? (
                  <>
                    <hr />
                    <h3>THE NERVE</h3>
                    <Answer result={item.result} />
                  </>
                ) : (
                  <div className="nv-note">
                    <p>
                      {item.state === 'pending'
                        ? 'This request has not been recorded as completed.'
                        : 'This request failed before a completed answer was saved.'}
                    </p>

                    {leaseActive && (
                      <p>
                        It may still be processing. Check saved history
                        before retrying.
                      </p>
                    )}

                    <button
                      type="button"
                      className="secondary"
                      disabled={
                        unavailable ||
                        leaseActive ||
                        (item.interaction_type === 'briefing' && !canBrief)
                      }
                      onClick={() => void send({
                        request_id: item.request_id,
                        kind: item.interaction_type,
                        message: item.prompt_summary,
                      })}
                    >
                      Retry original request
                    </button>
                  </div>
                )}
              </article>
            );
          })}

          <Pager
            offset={history.data.offset}
            limit={history.data.limit}
            total={history.data.total}
            disabled={busy}
            onChange={setOffset}
          />
        </>
      )}

      {latest && !latestInHistory && !history.error && (
        <section className="nv-card">
          <h3>Latest saved answer</h3>
          <Answer result={latest.result} />
        </section>
      )}

      <Failure error={error} />

      {waitSeconds > 0 && (
        <p role="status">
          You can retry in approximately {waitSeconds} seconds.
          No automatic retry will be sent.
        </p>
      )}

      {retryInput && !busy && (
        <section className="nv-note">
          <p>
            The original request ID has been kept.
            Check saved history if the outcome is uncertain.
          </p>

          <div className="nv-buttons">
            <button
              type="button"
              className="primary"
              disabled={unavailable}
              onClick={() => void send(retryInput)}
            >
              Retry same request
            </button>

            <button
              type="button"
              className="secondary"
              onClick={() => setRetryInput(null)}
            >
              Set aside and write another question
            </button>
          </div>

          <p className="nv-small muted">
            Setting it aside does not cancel a request already
            processing on the server.
          </p>
        </section>
      )}

      {!enabled && (
        <p className="nv-note">
          AI processing is disabled. The business owner can enable it
          in NERVE’s AI settings. Saved history remains available.
        </p>
      )}

      <form
        className="nv-card"
        onSubmit={(event) => {
          event.preventDefault();

          if (!message.trim() || retryInput) return;

          void send({
            request_id: crypto.randomUUID(),
            kind: 'chat',
            message: message.trim(),
          });
        }}
      >
        <label htmlFor="nerve-question">
          Ask THE NERVE
        </label>

        <textarea
          id="nerve-question"
          rows={4}
          maxLength={4000}
          value={message}
          disabled={busy || retryInput !== null || !enabled}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="What needs my attention in this business?"
        />

        <p className="muted nv-small">
          {message.length}/4,000 characters.
          Answers use your authorised records and may contain mistakes.
        </p>

        <div className="nv-buttons">
          <button
            type="submit"
            className="primary"
            disabled={
              unavailable ||
              retryInput !== null ||
              !message.trim()
            }
          >
            {busy ? 'Working…' : 'Send question'}
          </button>

          {canBrief && (
            <button
              type="button"
              className="secondary"
              disabled={unavailable || retryInput !== null}
              onClick={() => void send({
                request_id: crypto.randomUUID(),
                kind: 'briefing',
                message: 'Generate my business briefing.',
              })}
            >
              Generate briefing
            </button>
          )}
        </div>

        {busy && (
          <p role="status" className="nv-note">
            Preparing and saving your answer. This may take up to a
            minute. Stay on this screen; do not submit it again.
          </p>
        )}
      </form>
    </div>
  );
}

function Conversations({
  enabled,
  canBrief,
}: {
  enabled: boolean;
  canBrief: boolean;
}) {
  const [offset, setOffset] = useState(0);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const [selected, setSelected] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const [createInput, setCreateInput] = useState<{
    conversation_id: string;
    title: string;
  } | null>(null);

  const locked = useRef(false);

  const list = useNerveQuery(
    selected ? null : `/conversations?offset=${offset}`,
    nerveConversationsSchema,
  );

  async function create() {
    if (locked.current || !enabled) return;

    locked.current = true;
    setBusy(true);
    setError(null);

    const input = createInput ?? {
        conversation_id: crypto.randomUUID(),
        title: title.trim() || 'Business conversation',
    };

    setCreateInput(input);

    try {
      const data = await nerveRequest(
        '/conversations',
        nerveCreatedSchema,
        {
          method: 'POST',
          body: input,
        },
      );

      setCreateInput(null);
      setTitle('');

      setSelected({
        id: data.conversation.conversation_id,
        title: data.conversation.title,
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error('Could not create the conversation.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (selected) {
    return (
      <ChatThread
        key={selected.id}
        id={selected.id}
        title={selected.title}
        enabled={enabled}
        canBrief={canBrief}
        onBack={() => {
          setSelected(null);
          list.reload();
        }}
        onDeleted={() => {
          setSelected(null);
          setOffset(0);
          list.reload();
        }}
      />
    );
  }

  return (
    <div className="nv-stack">
      <div className="nv-heading">
        <div>
          <h2>Your conversations</h2>
          <p className="muted">
            Conversations are private to your account.
          </p>
        </div>

        <button
          type="button"
          className="secondary"
          onClick={list.reload}
          disabled={busy || list.loading}
        >
          Refresh list
        </button>
      </div>

      <form
        className="nv-card nv-search"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <label>
          Conversation title
          <input
            value={title}
            maxLength={120}
            disabled={busy || createInput !== null}
            placeholder="Business priorities"
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <button
          type="submit"
          className="primary"
          disabled={busy || !enabled}
        >
          {busy
            ? 'Creating…'
            : error && createInput
                ? 'Retry creation'
                : 'New conversation'}
        </button>
      </form>

      {!enabled && (
        <p className="nv-note">
          AI is disabled. You can read your saved conversations.
          Ask the business owner to enable AI before starting a chat.
        </p>
      )}

      <Failure error={error} />
      <Failure error={list.error} />
      {list.loading && <Loading />}

      {list.data && (
        <>
          {list.data.conversations.length === 0 && (
            <p>No accessible conversations on this page.</p>
          )}

          <div className="nv-conversations">
            {list.data.conversations.map((conversation) => (
              <button
                type="button"
                className="nv-conversation"
                key={conversation.conversation_id}
                disabled={busy}
                onClick={() =>
                  setSelected({
                    id: conversation.conversation_id,
                    title: conversation.title,
                  })
                }
              >
                <span>
                  <strong>{conversation.title}</strong>
                  <span className="muted nv-small">
                    {nerveDate(conversation.created_at)}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <Pager
            offset={list.data.offset}
            limit={list.data.limit}
            total={list.data.total}
            disabled={busy}
            onChange={setOffset}
          />
        </>
      )}
    </div>
  );
}

function Settings({
  permissions,
}: {
  permissions: string[];
}) {
  const settings = useNerveQuery('/settings', nerveSettingsSchema);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const locked = useRef(false);

  const canManage =
    settings.data?.can_manage === true &&
    permissions.includes('nerve.manage');

  async function update(enabled: boolean) {
    if (locked.current || !canManage) return;

    locked.current = true;
    setBusy(true);
    setError(null);

    try {
      await nerveRequest('/settings', nerveConfiguredSchema, {
        method: 'PATCH',
        body: { enabled },
      });

      settings.reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause
          : new Error('Could not update AI settings.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="nv-stack">
      <div className="nv-heading">
        <div>
          <h2>AI settings</h2>
          <p className="muted">
            Control whether THE NERVE may send authorised business context
            to the configured AI provider.
          </p>
        </div>

        <button
          type="button"
          className="secondary"
          disabled={busy || settings.loading}
          onClick={settings.reload}
        >
          Refresh setting
        </button>
      </div>

      {settings.loading && <Loading />}
      <Failure error={settings.error} />
      <Failure error={error} />

      {settings.data && (
        <section className="nv-card">
          <h3>AI processing</h3>

          <p>
            Current state:{' '}
            <strong>
              {settings.data.enabled ? 'Enabled' : 'Disabled'}
            </strong>
          </p>

          <p className="muted">
            The business pulse can still be viewed while AI processing is
            disabled. AI questions and briefings require this setting to be
            enabled.
          </p>

          {canManage ? (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void update(!settings.data!.enabled)}
            >
              {busy
                ? 'Saving…'
                : settings.data.enabled
                  ? 'Disable AI processing'
                  : 'Enable AI processing'}
            </button>
          ) : (
            <p className="nv-note">
              Only an authorised Business Owner can change this setting.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function NerveWorkspace({ permissions }: Props) {
  const [view, setView] =
    useState<'pulse' | 'chat' | 'settings'>('pulse');

  const settings = useNerveQuery('/settings', nerveSettingsSchema);

  const canChat = permissions.includes('nerve.chat');
  const canBrief = permissions.includes('nerve.insights');
  const aiEnabled = settings.data?.enabled === true;

  return (
    <div className="nv">
      <header className="nv-banner">
        <p className="eyebrow">VISION-OS</p>
        <h1>THE NERVE</h1>
        <p>
          Understand what needs attention across your business,
          explore the records, and ask for practical next steps.
        </p>
      </header>

      <nav className="nv-tabs" aria-label="NERVE sections">
        <button
          type="button"
          className={view === 'pulse' ? 'primary' : 'secondary'}
          aria-pressed={view === 'pulse'}
          onClick={() => setView('pulse')}
        >
          Business pulse
        </button>

        {canChat && (
          <button
            type="button"
            className={view === 'chat' ? 'primary' : 'secondary'}
            aria-pressed={view === 'chat'}
            onClick={() => setView('chat')}
          >
            AI conversations
          </button>
        )}

        <button
          type="button"
          className={view === 'settings' ? 'primary' : 'secondary'}
          aria-pressed={view === 'settings'}
          onClick={() => setView('settings')}
        >
          AI settings
        </button>
      </nav>

      {view === 'pulse' && <Pulse />}

      {view === 'chat' && canChat && (
        <>
          {settings.loading && <Loading />}
          <Failure error={settings.error} />

          {!settings.loading && !settings.error && (
            <Conversations
              enabled={aiEnabled}
              canBrief={canBrief}
            />
          )}
        </>
      )}

      {view === 'settings' && (
        <Settings permissions={permissions} />
      )}
    </div>
  );
}

export default function NervePage(props: Props) {
  if (!props.permissions.includes('nerve.read')) {
    return (
      <section className="panel">
        <h1>NERVE access unavailable</h1>
        <p>
          Your account does not have permission to open this module.
        </p>
      </section>
    );
  }

  return (
    <NerveWorkspace
      key={
        `${props.businessId}:${props.currentUserId}:` +
        [...props.permissions].sort().join('|')
      }
      {...props}
    />
  );
}
