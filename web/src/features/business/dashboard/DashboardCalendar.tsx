import { useCallback, useEffect, useState } from 'react';
import {
  CalendarApiError,
  listCalendarEvents,
  type CalendarEvent,
} from '../../../lib/calendarApi';
import { AddEventModal } from './AddEventModal';
import { EventPopover } from './EventPopover';
import './DashboardCalendar.css';

export type DashboardCalendarProps = {
  canManage: boolean;
};

type CalendarLoadState = {
  key: string;
  events: CalendarEvent[];
  error: string;
};

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function isoOf(y: number, m: number, d: number): string {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

function monthRange(y: number, m: number): {
  from: string;
  to: string;
} {
  const from = isoOf(y, m, 1);
  const lastDay = new Date(y, m + 1, 0).getDate();
  const to = isoOf(y, m, lastDay);

  return { from, to };
}

function eventLabel(event: CalendarEvent): string {
  if (event.is_all_day) return event.title;

  const time = event.start_time?.slice(0, 5) ?? '';
  return time ? `${time} ${event.title}` : event.title;
}

export function DashboardCalendar({
  canManage,
}: DashboardCalendarProps) {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  const [loadState, setLoadState] = useState<CalendarLoadState>({
    key: '',
    events: [],
    error: '',
  });

  const [addingOnDate, setAddingOnDate] = useState<string | null>(
    null,
  );
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [popover, setPopover] = useState<{
    event: CalendarEvent;
    anchor: DOMRect;
  } | null>(null);

  const [revision, setRevision] = useState(0);

  const reload = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);

  const requestKey = `${year}-${month}-${revision}`;
  const currentLoad =
    loadState.key === requestKey ? loadState : null;
  const events = currentLoad?.events ?? [];
  const loading = currentLoad === null;
  const error = currentLoad?.error ?? '';

  useEffect(() => {
    let active = true;
    const key = `${year}-${month}-${revision}`;
    const { from, to } = monthRange(year, month);

    listCalendarEvents(from, to)
      .then((list) => {
        if (!active) return;

        setLoadState({
          key,
          events: list,
          error: '',
        });
      })
      .catch((cause: unknown) => {
        if (!active) return;

        setLoadState({
          key,
          events: [],
          error:
            cause instanceof CalendarApiError
              ? cause.message
              : 'Could not load calendar events.',
        });
      });

    return () => {
      active = false;
    };
  }, [year, month, revision]);

  function shift(delta: number) {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
  }

  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startWeekday = (firstDay.getDay() + 6) % 7;

  const monthLabel = firstDay.toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
  });

  const todayDay =
    today.getFullYear() === year && today.getMonth() === month
      ? today.getDate()
      : null;

  const eventsByDay = new Map<number, CalendarEvent[]>();

  for (const event of events) {
    const [, , day] = event.event_date.split('-').map(Number);
    const list = eventsByDay.get(day) ?? [];

    list.push(event);
    eventsByDay.set(day, list);
  }

  const cells: Array<number | null> = [];

  for (let index = 0; index < startWeekday; index += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(day);
  }

  function openAdd(day: number) {
    if (!canManage) return;

    setPopover(null);
    setAddingOnDate(isoOf(year, month, day));
  }

  function openEvent(event: CalendarEvent, target: HTMLElement) {
    setAddingOnDate(null);
    setPopover({
      event,
      anchor: target.getBoundingClientRect(),
    });
  }

  function handleSaved(saved: CalendarEvent) {
    // If the saved event falls outside the visible month, jump to it.
    const [savedYear, savedMonth] = saved.event_date
      .split('-')
      .map(Number);

    if (savedYear !== year || savedMonth - 1 !== month) {
      setYear(savedYear);
      setMonth(savedMonth - 1);
    } else {
      reload();
    }
  }

  return (
    <section className="dash-calendar">
      <header className="dash-calendar__head">
        <h2 className="dash-calendar__title">
          What&apos;s coming next
        </h2>

        <div className="dash-calendar__controls">
          <button
            type="button"
            onClick={() => shift(-1)}
            aria-label="Previous month"
          >
            ‹
          </button>

          <span className="dash-calendar__month">
            {monthLabel}
          </span>

          <button
            type="button"
            onClick={() => shift(1)}
            aria-label="Next month"
          >
            ›
          </button>
        </div>
      </header>

      {error && (
        <p className="dash-calendar__error" role="alert">
          {error}
        </p>
      )}

      <div className="dash-calendar__grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
          (dayName) => (
            <span
              key={dayName}
              className="dash-calendar__weekday"
            >
              {dayName}
            </span>
          ),
        )}

        {cells.map((day, index) => {
          if (day === null) {
            return (
              <span
                key={`b-${index}`}
                className="dash-calendar__blank"
              />
            );
          }

          const isToday = day === todayDay;
          const dayEvents = eventsByDay.get(day) ?? [];

          return (
            <div
              key={day}
              className={
                'dash-calendar__day' +
                (isToday ? ' is-today' : '') +
                (canManage ? ' is-clickable' : '')
              }
              role={canManage ? 'button' : undefined}
              tabIndex={canManage ? 0 : undefined}
              aria-label={
                canManage ? `Add event on day ${day}` : undefined
              }
              onClick={() => openAdd(day)}
              onKeyDown={(event) => {
                if (!canManage) return;

                if (
                  event.key === 'Enter' ||
                  event.key === ' '
                ) {
                  event.preventDefault();
                  openAdd(day);
                }
              }}
            >
              <span className="dash-calendar__daynum">{day}</span>

              {dayEvents.slice(0, 3).map((calendarEvent) => (
                <button
                  type="button"
                  key={calendarEvent.event_id}
                  className="dash-calendar__event"
                  title={eventLabel(calendarEvent)}
                  onClick={(event) => {
                    event.stopPropagation();
                    openEvent(
                      calendarEvent,
                      event.currentTarget,
                    );
                  }}
                >
                  {eventLabel(calendarEvent)}
                </button>
              ))}

              {dayEvents.length > 3 && (
                <span className="dash-calendar__more">
                  +{dayEvents.length - 3} more
                </span>
              )}
            </div>
          );
        })}
      </div>

      {loading && (
        <p className="dash-calendar__loading" role="status">
          Loading…
        </p>
      )}

      {!loading && events.length === 0 && (
        <p className="dash-calendar__empty">
          {canManage
            ? 'No events yet. Click a date to add one.'
            : 'No events this month.'}
        </p>
      )}

      {addingOnDate && (
        <AddEventModal
          initialDate={addingOnDate}
          onSaved={handleSaved}
          onClose={() => setAddingOnDate(null)}
        />
      )}

      {editing && (
        <AddEventModal
          initialDate={editing.event_date}
          existing={editing}
          onSaved={handleSaved}
          onClose={() => setEditing(null)}
        />
      )}

      {popover && (
        <EventPopover
          event={popover.event}
          anchor={popover.anchor}
          canManage={canManage}
          onEdit={() => {
            setEditing(popover.event);
            setPopover(null);
          }}
          onDeleted={reload}
          onClose={() => setPopover(null)}
        />
      )}
    </section>
  );
}