import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import {
  CalendarApiError,
  createCalendarEvent,
  updateCalendarEvent,
  type CalendarEvent,
} from '../../../lib/calendarApi';
import { getBusinessContext } from '../../../lib/businessApi';
import {
  getBusinessMembers,
  type BusinessMember,
} from '../../../lib/membersApi';

import './AddEventModal.css';

export type AddEventModalProps = {
  initialDate: string;
  existing?: CalendarEvent | null;
  onSaved: (event: CalendarEvent) => void;
  onClose: () => void;
};

function humanDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return date.toLocaleDateString('en-ZA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function memberLabel(member: BusinessMember): string {
  return `${member.first_name} ${member.last_name}`.trim() ||
    member.email;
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

  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [assignedUserId, setAssignedUserId] = useState<number | null>(
    existing?.assigned_user_id ?? null,
  );
  const [membersLoading, setMembersLoading] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();

    return () => dialog?.close();
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      getBusinessContext(),
      getBusinessMembers({
        limit: 50,
        offset: 0,
      }),
    ])
      .then(([context, response]) => {
        if (!active) {
          return;
        }

        if (context.onboarding_required || !context.user) {
          throw new Error('Your business workspace is unavailable.');
        }

        const activeMembers = response.members.filter(
          (member) => member.is_active,
        );

        setMembers(activeMembers);

        setAssignedUserId((current) => {
          if (existing?.assigned_user_id) {
            return existing.assigned_user_id;
          }

          return current ?? context.user.user_id;
        });

        setMembersLoading(false);
      })
      .catch((cause: unknown) => {
        if (!active) {
          return;
        }

        setError(
          cause instanceof Error
            ? cause.message
            : 'Could not load business users.',
        );
        setMembersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [existing?.assigned_user_id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!assignedUserId) {
      setError('Choose the user responsible for this task.');
      return;
    }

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
        assigned_user_id: assignedUserId,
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

        if (!busy) {
          onClose();
        }
      }}
    >
      <form onSubmit={submit}>
        <header className="event-modal__head">
          <h2 className="event-modal__title">
            {existing ? 'Edit task' : 'Add task'}
          </h2>

          <span className="event-modal__date">
            {humanDate(existing?.event_date ?? initialDate)}
          </span>
        </header>

        <div className="event-modal__body">
          <label className="event-modal__field">
            <span>Task title *</span>

            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={200}
              autoFocus
              disabled={busy}
              placeholder="Follow up with auditor"
            />
          </label>

          <label className="event-modal__field">
            <span>Assigned to *</span>

            <select
              value={assignedUserId ?? ''}
              onChange={(event) =>
                setAssignedUserId(Number(event.target.value) || null)
              }
              required
              disabled={busy || membersLoading}
            >
              <option value="">
                {membersLoading
                  ? 'Loading users…'
                  : 'Choose a user'}
              </option>

              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {memberLabel(member)} — {member.email}
                </option>
              ))}
            </select>
          </label>

          <label className="event-modal__field">
            <span>Notes</span>

            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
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
              onChange={(event) => setIsAllDay(event.target.checked)}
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
                  onChange={(event) =>
                    setStartTime(event.target.value)
                  }
                  required
                  disabled={busy}
                />
              </label>

              <label className="event-modal__field">
                <span>End time</span>

                <input
                  type="time"
                  value={endTime}
                  onChange={(event) =>
                    setEndTime(event.target.value)
                  }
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
            disabled={
              busy ||
              membersLoading ||
              title.trim().length === 0 ||
              assignedUserId === null
            }
          >
            {busy
              ? 'Saving…'
              : existing
                ? 'Save changes'
                : 'Save task'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}