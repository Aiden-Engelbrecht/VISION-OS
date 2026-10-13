import { useEffect, useRef, useState } from 'react';

import {
  CalendarApiError,
  deleteCalendarEvent,
  setCalendarEventComplete,
  type CalendarEvent,
} from '../../../lib/calendarApi';

import './EventPopover.css';

export type EventPopoverProps = {
  event: CalendarEvent;
  anchor: DOMRect;
  canManage: boolean;
  canComplete: boolean;
  onEdit: () => void;
  onUpdated: (event: CalendarEvent) => void;
  onDeleted: () => void;
  onClose: () => void;
};

function humanTime(value: string | null): string {
  return value ? value.slice(0, 5) : '';
}

export function EventPopover({
  event,
  anchor,
  canManage,
  canComplete,
  onEdit,
  onUpdated,
  onDeleted,
  onClose,
}: EventPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  const [currentEvent, setCurrentEvent] = useState(event);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setCurrentEvent(event);
  }, [event]);

  useEffect(() => {
    function onDocumentClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        onClose();
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('mousedown', onDocumentClick);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('mousedown', onDocumentClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  async function toggleComplete() {
    setBusy(true);
    setError('');

    try {
      const updated = await setCalendarEventComplete(
        currentEvent.event_id,
        currentEvent.revision,
        !currentEvent.is_complete,
      );

      setCurrentEvent(updated);
      onUpdated(updated);
    } catch (cause) {
      setError(
        cause instanceof CalendarApiError
          ? cause.message
          : 'Could not update this task.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteEvent() {
    setBusy(true);
    setError('');

    try {
      await deleteCalendarEvent(currentEvent.event_id);
      onDeleted();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof CalendarApiError
          ? cause.message
          : 'Could not delete the task.',
      );
      setBusy(false);
    }
  }

  const style: React.CSSProperties = {
    position: 'fixed',
    top: Math.min(anchor.bottom + 6, window.innerHeight - 260),
    left: Math.min(anchor.left, window.innerWidth - 300),
    zIndex: 200,
  };

  return (
    <div
      ref={rootRef}
      className="event-pop"
      style={style}
      role="dialog"
      aria-label="Task details"
    >
      <header className="event-pop__head">
        <div className="event-pop__heading">
          {canComplete && (
            <button
              type="button"
              className={
                'event-pop__complete' +
                (currentEvent.is_complete ? ' is-complete' : '')
              }
              onClick={() => void toggleComplete()}
              disabled={busy}
              aria-pressed={currentEvent.is_complete}
              aria-label={
                currentEvent.is_complete
                  ? 'Mark task incomplete'
                  : 'Mark task complete'
              }
              title={
                currentEvent.is_complete
                  ? 'Mark incomplete'
                  : 'Mark complete'
              }
            >
              <span aria-hidden="true">✓</span>
            </button>
          )}

          <h3
            className={
              'event-pop__title' +
              (currentEvent.is_complete ? ' is-complete' : '')
            }
          >
            {currentEvent.title}
          </h3>
        </div>

        <button
          type="button"
          className="event-pop__close"
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
        >
          ×
        </button>
      </header>

      <div className="event-pop__body">
        <p className="event-pop__meta">
          {currentEvent.is_all_day
            ? 'All day'
            : `${humanTime(currentEvent.start_time)}${
                currentEvent.end_time
                  ? ` – ${humanTime(currentEvent.end_time)}`
                  : ''
              }`}
        </p>

        <p className="event-pop__assignee">
          Assigned to{' '}
          <strong>
            {currentEvent.assigned_user_name ?? 'Unknown user'}
          </strong>
        </p>

        {currentEvent.description && (
          <p className="event-pop__notes">
            {currentEvent.description}
          </p>
        )}

        {currentEvent.created_by_name && (
          <p className="event-pop__author">
            Added by {currentEvent.created_by_name}
          </p>
        )}

        {error && (
          <p className="event-pop__error" role="alert">
            {error}
          </p>
        )}
      </div>

      {canManage && (
        <footer className="event-pop__foot">
          {!confirmingDelete ? (
            <>
              <button
                type="button"
                className="event-pop__edit"
                onClick={onEdit}
                disabled={busy}
              >
                Edit
              </button>

              <button
                type="button"
                className="event-pop__delete"
                onClick={() => setConfirmingDelete(true)}
                disabled={busy}
              >
                Delete
              </button>
            </>
          ) : (
            <>
              <span className="event-pop__confirm">
                Delete this task?
              </span>

              <button
                type="button"
                className="event-pop__cancel"
                onClick={() => setConfirmingDelete(false)}
                disabled={busy}
              >
                Cancel
              </button>

              <button
                type="button"
                className="event-pop__delete"
                onClick={() => void deleteEvent()}
                disabled={busy}
              >
                {busy ? 'Deleting…' : 'Yes, delete'}
              </button>
            </>
          )}
        </footer>
      )}
    </div>
  );
}