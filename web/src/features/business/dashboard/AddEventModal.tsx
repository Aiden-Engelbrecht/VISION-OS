import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CalendarApiError,
  createCalendarEvent,
  updateCalendarEvent,
  type CalendarEvent,
} from '../../../lib/calendarApi';
import './AddEventModal.css';

export type AddEventModalProps = {
  /** ISO date YYYY-MM-DD the user clicked. */
  initialDate: string;
  /** Pass an existing event to edit; omit to create a new one. */
  existing?: CalendarEvent | null;
  onSaved: (event: CalendarEvent) => void;
  onClose: () => void;
};

function humanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function AddEventModal({
  initialDate,
  existing,
  onSaved,
  onClose,
}: AddEventModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(
    existing?.description ?? '',
  );
  const [isAllDay, setIsAllDay] = useState(
    existing ? existing.is_all_day : true,
  );
  const [startTime, setStartTime] = useState(
    existing?.start_time?.slice(0, 5) ?? '09:00',
  );
  const [endTime, setEndTime] = useState(
    existing?.end_time?.slice(0, 5) ?? '',
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        event_date: existing?.event_date ?? initialDate,
        is_all_day: isAllDay,
        start_time: isAllDay ? null : startTime || null,
        end_time: isAllDay ? null : endTime || null,
      };

      const saved = existing
        ? await updateCalendarEvent(
            existing.event_id,
            existing.revision,
            payload,
          )
        : await createCalendarEvent(payload);

      onSaved(saved);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof CalendarApiError
          ? cause.message
          : 'Could not save the event.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="event-modal"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit}>
        <header className="event-modal__head">
          <h2 className="event-modal__title">
            {existing ? 'Edit event' : 'Add event'}
          </h2>
          <span className="event-modal__date">
            {humanDate(existing?.event_date ?? initialDate)}
          </span>
        </header>

        <div className="event-modal__body">
          <label className="event-modal__field">
            <span>Title *</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={200}
              autoFocus
              disabled={busy}
              placeholder="Follow up with auditor"
            />
          </label>

          <label className="event-modal__field">
            <span>Notes</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              rows={3}
              disabled={busy}
              placeholder="Optional details"
            />
          </label>

          <label className="event-modal__checkbox">
            <input
              type="checkbox"
              checked={isAllDay}
              onChange={(e) => setIsAllDay(e.target.checked)}
              disabled={busy}
            />
            <span>All day</span>
          </label>

          {!isAllDay && (
            <div className="event-modal__times">
              <label className="event-modal__field">
                <span>Start time *</span>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  disabled={busy}
                />
              </label>

              <label className="event-modal__field">
                <span>End time</span>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  disabled={busy}
                />
              </label>
            </div>
          )}

          {error && (
            <p className="event-modal__error" role="alert">
              {error}
            </p>
          )}
        </div>

        <footer className="event-modal__foot">
          <button
            type="button"
            className="event-modal__cancel"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="event-modal__save"
            disabled={busy || title.trim().length === 0}
          >
            {busy
              ? 'Saving…'
              : existing
                ? 'Save changes'
                : 'Save event'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}