import { useEffect, useRef, useState } from 'react';
import {
  CalendarApiError,
  deleteCalendarEvent,
  type CalendarEvent,
} from '../../../lib/calendarApi';
import './EventPopover.css';

export type EventPopoverProps = {
  event: CalendarEvent;
  anchor: DOMRect;
  canManage: boolean;
  onEdit: () => void;
  onDeleted: () => void;
  onClose: () => void;
};

function humanTime(value: string | null): string {
  if (!value) return '';
  return value.slice(0, 5);
}

export function EventPopover({
  event,
  anchor,
  canManage,
  onEdit,
  onDeleted,
  onClose,
}: EventPopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) {
        onClose();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  async function doDelete() {
    setBusy(true);
    setError('');
    try {
      await deleteCalendarEvent(event.event_id);
      onDeleted();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof CalendarApiError
          ? cause.message
          : 'Could not delete the event.',
      );
      setBusy(false);
    }
  }

  // Position: prefer below the anchor, clamp to viewport.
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
      aria-label="Event details"
    >
      <header className="event-pop__head">
        <h3 className="event-pop__title">{event.title}</h3>
        <button
          type="button"
          className="event-pop__close"
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>
      </header>

      <div className="event-pop__body">
        <p className="event-pop__meta">
          {event.is_all_day
            ? 'All day'
            : `${humanTime(event.start_time)}${
                event.end_time
                  ? ` – ${humanTime(event.end_time)}`
                  : ''
              }`}
        </p>

        {event.description && (
          <p className="event-pop__notes">{event.description}</p>
        )}

        {event.created_by_name && (
          <p className="event-pop__author">
            Added by {event.created_by_name}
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
                Delete this event?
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
                onClick={() => void doDelete()}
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