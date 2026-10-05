import {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  NerveApiError,
  nerveConversationsSchema,
  nerveCreatedSchema,
  nerveDate,
  nerveDeletedSchema,
  nerveMessagesSchema,
  nerveRequest,
  nerveSentSchema,
  nerveText,
} from '../../lib/nerveApi';

import type {
  NerveAnswer,
  NerveChatInput,
} from '../../lib/nerveApi';

import { useNerveQuery } from './useNerveQuery';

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
                For example: "What compliance and overdue work
                needs attention?"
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
          in NERVE's AI settings. Saved history remains available.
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

export function AiConversation({
  enabled,
  canBrief,
}: {
  enabled: boolean;
  canBrief: boolean;
}) {
  return <Conversations enabled={enabled} canBrief={canBrief} />;
}