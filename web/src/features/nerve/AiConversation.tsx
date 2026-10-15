import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';

import {
  NerveApiError,
  nerveConversationsSchema,
  nerveCreatedSchema,
  nerveDate,
  nerveDeletedSchema,
  nerveLabels,
  nerveMessagesSchema,
  nerveRequest,
  nerveSentSchema,
} from '../../lib/nerveApi';

import type {
  NerveAnswer,
  NerveChatInput,
} from '../../lib/nerveApi';

import { useNerveQuery } from './useNerveQuery';

type SelectedConversation = {
  id: string;
  title: string;
};

function Failure({
  error,
}: {
  error?: Error | null;
}) {
  if (!error) return null;

  return (
    <div className="nv-error" role="alert">
      <strong>Something went wrong</strong>
      <p>{error.message}</p>

      {error instanceof NerveApiError &&
        error.status === 401 && (
          <p>Please sign out, then sign in again.</p>
        )}

      {error instanceof NerveApiError &&
        error.status === 403 && (
          <p>
            Your access may have changed. Return to the workspace
            and try again.
          </p>
        )}
    </div>
  );
}

function Loading() {
  return (
    <div className="nv-loading" role="status">
      Loading conversation…
    </div>
  );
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
  if (total <= limit) return null;

  return (
    <div className="nv-pagination">
      <span>
        {offset + 1}–{Math.min(offset + limit, total)} of {total}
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

function friendlySourceLabel(sourceId: unknown) {
  const [kind] = String(sourceId ?? '').split(':');

  if (
    kind &&
    Object.prototype.hasOwnProperty.call(nerveLabels, kind)
  ) {
    return nerveLabels[kind as keyof typeof nerveLabels];
  }

  return 'Business record';
}

function sourceLabels(result?: NerveAnswer | null) {
  if (!result) return [];

  return result.sources
    .map((source) => friendlySourceLabel(source.source_id))
    .filter(
      (label, index, all) =>
        label !== 'Business record' &&
        all.indexOf(label) === index,
    );
}

function formatAnswer(text: string) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const bulletPattern = /^(?:[•*-]|\d+[.)])\s+/;

  const bulletPoints = lines
    .filter((line) => bulletPattern.test(line))
    .map((line) => line.replace(bulletPattern, ''));

  const normalLines = lines.filter(
    (line) => !bulletPattern.test(line),
  );

  return {
    introduction: normalLines[0] ?? '',
    closing: normalLines.slice(1),
    bulletPoints,
  };
}

function Answer({
  result,
}: {
  result: NerveAnswer;
}) {
  const navigate = useNavigate();
  const formatted = formatAnswer(result.answer);

  const featuredRecommendation =
    result.recommendations[0] ?? null;

  return (
    <div className="nv-answer">
      <section className="nv-answer-card">
        <div className="nv-answer-card__title">
          <span className="nv-answer-card__mark">✦</span>

          <div>
            <p className="nv-kicker">THE NERVE</p>
            <h3>Business summary</h3>
          </div>
        </div>

        {formatted.introduction && (
          <p className="nv-answer-card__intro">
            {formatted.introduction}
          </p>
        )}

        {formatted.bulletPoints.length > 0 && (
          <ol className="nv-findings">
            {formatted.bulletPoints.map((point, index) => (
              <li key={`${point}-${index}`}>{point}</li>
            ))}
          </ol>
        )}

        {formatted.closing.map((paragraph, index) => (
          <p
            className="nv-answer-card__paragraph"
            key={index}
          >
            {paragraph}
          </p>
        ))}
      </section>

      {featuredRecommendation && (
        <section className="nv-action-card">
          <div>
            <p className="nv-kicker">Suggested action</p>

            <h3>{featuredRecommendation.title}</h3>

            <p>{featuredRecommendation.reason}</p>
          </div>

          {featuredRecommendation.action ? (
            <button
              type="button"
              className="nv-review-button"
              onClick={() =>
                navigate(featuredRecommendation.action!.path)
              }
            >
              {featuredRecommendation.action.label}
            </button>
          ) : null}
        </section>
      )}

      {result.recommendations.length > 1 && (
        <section className="nv-more-actions">
          <p className="nv-kicker">
            More recommended actions
          </p>

          <ol>
            {result.recommendations.slice(1).map(
              (item, index) => (
                <li key={`${item.title}-${index}`}>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.reason}</span>
                  </div>

                  {item.action ? (
                    <button
                      type="button"
                      className="nv-review-button"
                      onClick={() => navigate(item.action!.path)}
                    >
                      {item.action.label}
                    </button>
                  ) : null}
                </li>
              ),
            )}
          </ol>
        </section>
      )}

      {result.limitations.length > 0 && (
        <details className="nv-limitations">
          <summary>Coverage and limitations</summary>

          <ul>
            {result.limitations.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ContextPanel({
  result,
}: {
  result?: NerveAnswer | null;
}) {
  const sources = sourceLabels(result);

  return (
    <aside className="nv-context">
      <div>
        <p className="nv-kicker">Using context</p>

        <div className="nv-context__chips">
          {sources.length > 0 ? (
            sources.map((source) => (
              <span key={source}>{source}</span>
            ))
          ) : (
            <span>THE NERVE</span>
          )}
        </div>
      </div>

      <div className="nv-context__sources">
        <p className="nv-kicker">Sources</p>

        {sources.length > 0 ? (
          <ul>
            {sources.map((source) => (
              <li key={source}>✓ {source}</li>
            ))}
          </ul>
        ) : (
          <p>Relevant business records will appear here.</p>
        )}
      </div>

      <div className="nv-context__notice">
        <strong>Approval required</strong>
        <p>
          THE NERVE provides recommendations. It will not make changes
          without your confirmation.
        </p>
      </div>

      {sources.includes('Verification Hub') && (
        <div className="nv-verification-notice">
          <strong>Simulated verification record</strong>
          <p>
            Verification Hub outcomes shown here are simulated workflow
            records. They are not real authority approval or proof of
            legal compliance.
          </p>
        </div>
      )}
    </aside>
  );
}

function EmptyThread({
  onSuggestion,
}: {
  onSuggestion: (question: string) => void;
}) {
  const suggestions = [
    'What needs my attention in this business?',
    'Which compliance work is most urgent?',
    'Give me a short business briefing.',
  ];

  return (
    <div className="nv-empty-thread">
      <span className="nv-empty-thread__mark">✦</span>

      <p className="nv-kicker">THE NERVE assistant</p>

      <h2>Ask about your business</h2>

      <p>
        Understand priorities, risks and work that needs attention
        using your authorised business records.
      </p>

      <div className="nv-suggestions">
        {suggestions.map((suggestion) => (
          <button
            type="button"
            key={suggestion}
            onClick={() => onSuggestion(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChatThread({
  id,
  title,
  enabled,
  canBrief,
  initialMessage = '',
  onDeleted,
}: {
  id: string;
  title: string;
  enabled: boolean;
  canBrief: boolean;
  initialMessage?: string;
  onDeleted: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryInput, setRetryInput] =
    useState<NerveChatInput | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now, setNow] = useState(Date.now());

  const [latest, setLatest] = useState<{
    requestId: string;
    result: NerveAnswer;
  } | null>(null);

  const locked = useRef(false);
  const messagesRef = useRef<HTMLDivElement | null>(null);

  const history = useNerveQuery(
    `/conversations/${id}/messages?offset=${offset}`,
    nerveMessagesSchema,
  );

  useEffect(() => {
    const messageArea = messagesRef.current;

    if (!messageArea) return;

    const frame = window.requestAnimationFrame(() => {
      messageArea.scrollTo({
        top: messageArea.scrollHeight,
        behavior: 'smooth',
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [
    busy,
    latest?.requestId,
    history.data?.messages.length,
  ]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!initialMessage) return;

    window.setTimeout(() => {
      document.getElementById('nerve-question')?.focus();
    }, 0);
  }, [initialMessage]);

  const retryAt =
    error instanceof NerveApiError ? error.retryAt : null;

  const waitSeconds = retryAt
    ? Math.max(0, Math.ceil((retryAt - now) / 1000))
    : 0;

  const accessBlocked =
    history.error instanceof NerveApiError &&
    [401, 403, 404].includes(history.error.status);

  const unavailable =
    busy ||
    !enabled ||
    waitSeconds > 0 ||
    accessBlocked ||
    history.data === null;

  const contextResult = useMemo(() => {
    if (latest) return latest.result;

    const completed = [...(history.data?.messages ?? [])]
      .reverse()
      .find(
        (item) =>
          item.state === 'completed' &&
          item.result,
      );

    return completed?.result ?? null;
  }, [history.data?.messages, latest]);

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

      setMessage('');
      setRetryInput(null);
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
          : new Error('Could not delete this conversation.'),
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const latestInHistory =
    latest &&
    history.data?.messages.some(
      (item) =>
        item.request_id === latest.requestId &&
        item.state === 'completed',
    );

  function fillQuestion(question: string) {
    setMessage(question);

    window.setTimeout(() => {
      document.getElementById('nerve-question')?.focus();
    }, 0);
  }

  return (
    <section className="nv-thread">
      <header className="nv-thread__header">
        <div>
          <p className="nv-kicker">Conversation</p>
          <h2>{title}</h2>
        </div>

        <div className="nv-thread__actions">
          <button
            type="button"
            className="nv-icon-button"
            title="Refresh saved history"
            aria-label="Refresh saved history"
            disabled={busy || history.loading}
            onClick={history.reload}
          >
            ↻
          </button>

          <button
            type="button"
            className="nv-text-button"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </button>
        </div>
      </header>

      {confirmDelete && (
        <section className="nv-confirm">
          <div>
            <strong>Delete this conversation?</strong>
            <p>Its saved exchanges will be permanently removed.</p>
          </div>

          <div className="nv-buttons">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              Keep conversation
            </button>

            <button
              type="button"
              className="nv-danger-button"
              disabled={busy}
              onClick={() => void deleteConversation()}
            >
              Delete conversation
            </button>
          </div>
        </section>
      )}

      <Failure error={history.error} />
      <Failure error={error} />

      <div className="nv-thread__body">
        <div className="nv-chat">
          <div
            ref={messagesRef}
            className="nv-thread__messages"
          >
            {history.loading && <Loading />}

            {history.data?.messages.length === 0 && (
              <EmptyThread onSuggestion={fillQuestion} />
            )}

            {history.data?.messages.map((item) => {
              const leaseActive =
                item.state === 'pending' &&
                Date.parse(item.lease_until) > now;

              return (
                <article
                  className="nv-message"
                  key={item.ai_interaction_id}
                >
                  <div className="nv-message__question">
                    <span>
                      {item.interaction_type === 'briefing'
                        ? 'Business briefing'
                        : 'You'}
                    </span>

                    <p>{item.prompt_summary}</p>
                  </div>

                  {item.state === 'completed' && item.result ? (
                    <Answer result={item.result} />
                  ) : (
                    <div className="nv-message__status">
                      <strong>
                        {item.state === 'pending'
                          ? 'Your request is still being processed.'
                          : 'This request was not completed.'}
                      </strong>

                      <p>
                        {leaseActive
                          ? 'Please wait a moment, then refresh the conversation history.'
                          : 'Check saved history before you retry this request.'}
                      </p>

                      <button
                        type="button"
                        className="secondary"
                        disabled={
                          unavailable ||
                          leaseActive ||
                          (
                            item.interaction_type === 'briefing' &&
                            !canBrief
                          )
                        }
                        onClick={() =>
                          void send({
                            request_id: item.request_id,
                            kind: item.interaction_type,
                            message: item.prompt_summary,
                          })
                        }
                      >
                        Retry request
                      </button>
                    </div>
                  )}
                </article>
              );
            })}

            {latest && !latestInHistory && !history.error && (
              <article className="nv-message">
                <Answer result={latest.result} />
              </article>
            )}
          </div>

          {history.data && (
            <Pager
              offset={history.data.offset}
              limit={history.data.limit}
              total={history.data.total}
              disabled={busy}
              onChange={setOffset}
            />
          )}

          {waitSeconds > 0 && (
            <p className="nv-retry-message" role="status">
              You can retry in approximately {waitSeconds} seconds.
            </p>
          )}

          {retryInput && !busy && (
            <section className="nv-retry-card">
              <strong>Your previous request was not confirmed.</strong>

              <p>
                Check saved history first. If the answer is not there,
                you can safely retry the same request.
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
                  Write another question
                </button>
              </div>
            </section>
          )}

          <form
            className="nv-composer"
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
            <label className="sr-only" htmlFor="nerve-question">
              Ask THE NERVE
            </label>

            <div className="nv-composer__box">
              <textarea
                id="nerve-question"
                rows={2}
                maxLength={4000}
                value={message}
                disabled={busy || retryInput !== null || !enabled}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Ask about your business…"
              />

              <button
                type="submit"
                className="nv-send-button"
                aria-label="Send question"
                disabled={
                  unavailable ||
                  retryInput !== null ||
                  !message.trim()
                }
              >
                {busy ? '…' : '↑'}
              </button>
            </div>

            <div className="nv-composer__footer">
              <p>
                {message.length}/4,000 · Uses only records you are
                authorised to access.
              </p>

              {canBrief && (
                <button
                  type="button"
                  className="nv-briefing-button"
                  disabled={unavailable || retryInput !== null}
                  onClick={() =>
                    void send({
                      request_id: crypto.randomUUID(),
                      kind: 'briefing',
                      message: 'Generate my business briefing.',
                    })
                  }
                >
                  Generate briefing
                </button>
              )}
            </div>
          </form>
        </div>

        <ContextPanel result={contextResult} />
      </div>
    </section>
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
  const [showCreate, setShowCreate] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const [selected, setSelected] =
    useState<SelectedConversation | null>(null);

  const [createInput, setCreateInput] = useState<{
    conversation_id: string;
    title: string;
  } | null>(null);

  const [initialMessage, setInitialMessage] = useState('');
  const locked = useRef(false);

  const list = useNerveQuery(
    `/conversations?offset=${offset}`,
    nerveConversationsSchema,
  );

  function titleFromQuestion(question: string) {
    const value = question.toLowerCase();

    if (value.includes('briefing')) return 'Business briefing';
    if (value.includes('compliance')) return 'Compliance priorities';
    if (value.includes('attention')) return 'Business priorities';

    return 'Business conversation';
  }

  async function create(question?: string) {
    if (locked.current || !enabled) return;

    locked.current = true;
    setBusy(true);
    setError(null);

    const input = createInput ?? {
      conversation_id: crypto.randomUUID(),
      title: question
        ? titleFromQuestion(question)
        : title.trim() || 'Business conversation',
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
      setShowCreate(false);
      setInitialMessage(question ?? '');

      setSelected({
        id: data.conversation.conversation_id,
        title: data.conversation.title,
      });

      list.reload();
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

  return (
    <div
      className={
        sidebarCollapsed
          ? 'nv-workspace is-sidebar-collapsed'
          : 'nv-workspace'
      }
    >
      <aside className="nv-sidebar">
        <div className="nv-sidebar__top">
          <div className="nv-sidebar__heading">
            <p className="nv-kicker">Private workspace</p>
            <h2>Conversations</h2>
          </div>

          <div className="nv-sidebar__tools">
            <button
              type="button"
              className="nv-sidebar__toggle"
              title={
                sidebarCollapsed
                  ? 'Expand conversations'
                  : 'Collapse conversations'
              }
              aria-label={
                sidebarCollapsed
                  ? 'Expand conversations'
                  : 'Collapse conversations'
              }
              onClick={() =>
                setSidebarCollapsed((value) => !value)
              }
            >
              {sidebarCollapsed ? '›' : '‹'}
            </button>

            <button
              type="button"
              className="nv-new-conversation"
              disabled={busy || !enabled}
              onClick={() => setShowCreate((value) => !value)}
            >
              <span>+</span>
              <span className="nv-new-conversation__label">
                New chat
              </span>
            </button>
          </div>
        </div>

        {showCreate && (
          <form
            className="nv-create-form"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <label htmlFor="conversation-title">
              Conversation title
            </label>

            <input
              id="conversation-title"
              value={title}
              maxLength={120}
              disabled={busy || createInput !== null}
              placeholder="e.g. October priorities"
              onChange={(event) => setTitle(event.target.value)}
            />

            <div className="nv-create-form__actions">
              <button
                type="button"
                className="nv-text-button"
                disabled={busy}
                onClick={() => {
                  setShowCreate(false);
                  setTitle('');
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="primary"
                disabled={busy || !enabled}
              >
                {busy
                  ? 'Creating…'
                  : error && createInput
                    ? 'Retry'
                    : 'Create'}
              </button>
            </div>
          </form>
        )}

        <Failure error={error} />
        <Failure error={list.error} />

        <div className="nv-conversation-list">
          {list.loading && <Loading />}

          {list.data?.conversations.length === 0 && (
            <p className="nv-sidebar__empty">
              Your saved conversations will appear here.
            </p>
          )}

          {list.data?.conversations.map((conversation) => (
            <button
              type="button"
              className={
                selected?.id === conversation.conversation_id
                  ? 'nv-conversation is-active'
                  : 'nv-conversation'
              }
              key={conversation.conversation_id}
              disabled={busy}
              onClick={() => {
                setInitialMessage('');

                setSelected({
                  id: conversation.conversation_id,
                  title: conversation.title,
                });
              }}
            >
              <strong>{conversation.title}</strong>
              <span>{nerveDate(conversation.created_at)}</span>
            </button>
          ))}
        </div>

        {list.data && (
          <Pager
            offset={list.data.offset}
            limit={list.data.limit}
            total={list.data.total}
            disabled={busy}
            onChange={setOffset}
          />
        )}
      </aside>

      <main className="nv-main">
        {selected ? (
          <ChatThread
            key={`${selected.id}:${initialMessage}`}
            id={selected.id}
            title={selected.title}
            enabled={enabled}
            canBrief={canBrief}
            initialMessage={initialMessage}
            onDeleted={() => {
              setInitialMessage('');
              setSelected(null);
              setOffset(0);
              list.reload();
            }}
          />
        ) : (
          <div className="nv-main__empty">
            <div className="nv-start-layout">
              <EmptyThread
                onSuggestion={(question) => {
                  void create(question);
                }}
              />

              <ContextPanel />
            </div>
          </div>
        )}
      </main>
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
  return (
    <Conversations
      enabled={enabled}
      canBrief={canBrief}
    />
  );
}