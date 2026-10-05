import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import {
  BASE,
  FrameworkListSchema,
  RequirementListSchema,
  messageOf,
  query,
  send,
} from '../../lib/complianceCompletionApi';

import type {
  Framework,
  Requirement,
} from '../../lib/complianceCompletionApi';

import { Skeleton } from '../../components/ui/Skeleton';

type DueItem = {
  requirement: Requirement;
  frameworkId: number;
  frameworkName: string;
};

type Load =
  | { kind: 'loading'; key: string }
  | { kind: 'error'; key: string; message: string }
  | { kind: 'ready'; key: string; items: DueItem[] };

type MonthCursor = {
  year: number;
  month: number;
};

const BUSINESS_TIME_ZONE = 'Africa/Johannesburg';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function businessDateParts() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  function getPart(type: 'year' | 'month' | 'day') {
    return Number(parts.find((part) => part.type === type)?.value);
  }

  return {
    year: getPart('year'),
    month: getPart('month'),
    day: getPart('day'),
  };
}

function toIso(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatShort(iso: string) {
  const [, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1].slice(0, 3)}`;
}

async function loadAllFrameworks(signal: AbortSignal) {
  const frameworks: Framework[] = [];
  let offset = 0;
  let total = 1;

  while (offset < total) {
    const page = await send(
      query(`${BASE}/frameworks`, {
        limit: 100,
        offset,
        active: 'true',
      }),
      FrameworkListSchema,
      { signal },
    );

    frameworks.push(...page.frameworks);
    total = page.pagination.total;

    const nextOffset = page.pagination.offset + page.pagination.limit;

    if (nextOffset <= offset || page.frameworks.length === 0) {
      break;
    }

    offset = nextOffset;
  }

  return frameworks;
}

async function loadAllRequirements(
  frameworkId: number,
  signal: AbortSignal,
) {
  const requirements: Requirement[] = [];
  let offset = 0;
  let total = 1;

  while (offset < total) {
    const page = await send(
      query(`${BASE}/requirements`, {
        framework_id: frameworkId,
        limit: 100,
        offset,
      }),
      RequirementListSchema,
      { signal },
    );

    requirements.push(...page.requirements);
    total = page.pagination.total;

    const nextOffset = page.pagination.offset + page.pagination.limit;

    if (nextOffset <= offset || page.requirements.length === 0) {
      break;
    }

    offset = nextOffset;
  }

  return requirements;
}

export function ComplianceSidebar({
  refreshKey,
}: {
  refreshKey?: number;
}) {
  const [state, setState] = useState<Load>({
    kind: 'loading',
    key: '',
  });
  const [attempt, setAttempt] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [todayIso, setTodayIso] = useState<string | null>(null);
  const [cursor, setCursor] = useState<MonthCursor | null>(null);

  const navigate = useNavigate();
  const requestKey = `${attempt}:${refreshKey ?? 0}`;

  useEffect(() => {
    function updateToday() {
      const today = businessDateParts();

      setTodayIso(toIso(today.year, today.month, today.day));
      setCursor((current) =>
        current ?? { year: today.year, month: today.month },
      );
    }

    updateToday();

    const timer = window.setInterval(updateToday, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const frameworks = await loadAllFrameworks(
          controller.signal,
        );

        const items: DueItem[] = [];

        for (const framework of frameworks) {
          if (controller.signal.aborted) return;

          const requirements = await loadAllRequirements(
            framework.framework_id,
            controller.signal,
          );

          for (const requirement of requirements) {
            if (requirement.next_due_date) {
              items.push({
                requirement,
                frameworkId: framework.framework_id,
                frameworkName: framework.framework_name,
              });
            }
          }
        }

        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            key: requestKey,
            items,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            kind: 'error',
            key: requestKey,
            message: messageOf(error),
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [requestKey]);

  const visibleState = useMemo<Load>(
    () =>
      state.key === requestKey
        ? state
        : { kind: 'loading', key: requestKey },
    [state, requestKey],
  );

  const byDate = useMemo(() => {
    const map = new Map<string, DueItem[]>();

    if (visibleState.kind !== 'ready') return map;

    for (const item of visibleState.items) {
      const date = item.requirement.next_due_date;
      if (!date) continue;

      const itemsForDate = map.get(date) ?? [];
      itemsForDate.push(item);
      map.set(date, itemsForDate);
    }

    return map;
  }, [visibleState]);

  const nextUp = useMemo(() => {
    if (visibleState.kind !== 'ready') return null;

    return (
      [...visibleState.items]
        .filter((item) => item.requirement.next_due_date !== null)
        .sort((a, b) =>
          (a.requirement.next_due_date ?? '').localeCompare(
            b.requirement.next_due_date ?? '',
          ),
        )[0] ?? null
    );
  }, [visibleState]);

  if (
    visibleState.kind === 'loading' ||
    !cursor ||
    !todayIso
  ) {
    return (
      <aside className="compliance__sidebar">
        <div className="compliance__sidebar-panel">
          <Skeleton width="50%" height={12} />
          <Skeleton width="100%" height={180} radius={8} />
        </div>
      </aside>
    );
  }

  if (visibleState.kind === 'error') {
    return (
      <aside className="compliance__sidebar">
        <div className="compliance__sidebar-panel">
          <span className="kicker">Due dates</span>
          <p className="compliance__notice">
            {visibleState.message}
          </p>
          <button
            type="button"
            className="compliance__sidebar-retry"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      </aside>
    );
  }

  // Nothing to show — no requirements have a due date yet.
  // Show a short message instead of an empty month grid.
  if (visibleState.items.length === 0) {
    return (
      <aside className="compliance__sidebar">
        <div className="compliance__sidebar-panel">
          <span className="kicker">Due dates</span>
          <p className="compliance__sidebar-action-meta">
            Nothing scheduled yet. Adopt a framework or set a review
            date on a requirement to see upcoming deadlines here.
          </p>
        </div>
      </aside>
    );
  }

  const firstOfMonth = new Date(cursor.year, cursor.month - 1, 1);
  const daysInMonth = new Date(
    cursor.year,
    cursor.month,
    0,
  ).getDate();
  const leadingDays = (firstOfMonth.getDay() + 6) % 7;
  const monthLabel = MONTHS[cursor.month - 1];

  const selectedItems = selectedDate
    ? byDate.get(selectedDate) ?? []
    : [];

  function changeMonth(direction: -1 | 1) {
    setSelectedDate(null);

    setCursor((current) => {
      if (!current) return current;

      const date = new Date(
        current.year,
        current.month - 1 + direction,
        1,
      );

      return {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
      };
    });
  }

  function openRequirement(item: DueItem) {
    navigate(
      `/compliance/frameworks/${item.frameworkId}/requirements/${item.requirement.requirement_id}`,
    );
  }

  return (
    <aside className="compliance__sidebar">
      <div className="compliance__sidebar-panel">
        <div className="compliance__sidebar-head">
          <button
            type="button"
            className="compliance__sidebar-nav"
            onClick={() => changeMonth(-1)}
            aria-label="Previous month"
          >
            ←
          </button>

          <span className="compliance__sidebar-month">
            {monthLabel} {cursor.year}
          </span>

          <button
            type="button"
            className="compliance__sidebar-nav"
            onClick={() => changeMonth(1)}
            aria-label="Next month"
          >
            →
          </button>
        </div>

        <div className="compliance__sidebar-weekdays">
          {WEEKDAYS.map((day, index) => (
            <span
              key={`${day}-${index}`}
              className="compliance__sidebar-weekday"
            >
              {day}
            </span>
          ))}
        </div>

        <div className="compliance__sidebar-days">
          {Array.from({ length: leadingDays }, (_, index) => (
            <span
              key={`blank-${index}`}
              className="compliance__sidebar-day compliance__sidebar-day--empty"
            />
          ))}

          {Array.from({ length: daysInMonth }, (_, index) => {
            const day = index + 1;
            const iso = toIso(cursor.year, cursor.month, day);
            const hasDue = byDate.has(iso);
            const isToday = iso === todayIso;
            const isSelected = iso === selectedDate;

            const classes = [
              'compliance__sidebar-day',
              hasDue ? 'has-due' : '',
              isToday ? 'is-today' : '',
              isSelected ? 'is-selected' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={iso}
                type="button"
                className={classes}
                disabled={!hasDue}
                aria-pressed={isSelected}
                aria-label={`${day} ${monthLabel}${
                  hasDue ? ', has due requirements' : ''
                }`}
                onClick={() =>
                  setSelectedDate(isSelected ? null : iso)
                }
              >
                {day}
              </button>
            );
          })}
        </div>
      </div>

      {selectedDate ? (
        <div className="compliance__sidebar-panel">
          <div className="compliance__sidebar-head-inline">
            <span className="kicker">{formatShort(selectedDate)}</span>
            <button
              type="button"
              className="compliance__sidebar-clear"
              onClick={() => setSelectedDate(null)}
            >
              Clear
            </button>
          </div>

          {selectedItems.length === 0 ? (
            <p className="compliance__sidebar-action-meta">
              No requirements due on this date.
            </p>
          ) : (
            <ul className="compliance__sidebar-list">
              {selectedItems.map((item) => (
                <SidebarItem
                  key={`${item.frameworkId}-${item.requirement.requirement_id}`}
                  item={item}
                  onOpen={() => openRequirement(item)}
                />
              ))}
            </ul>
          )}
        </div>
      ) : nextUp ? (
        <div className="compliance__sidebar-panel compliance__sidebar-panel--action">
          <span className="kicker">Next action</span>

          <p className="compliance__sidebar-action-title">
            {nextUp.requirement.requirement_title}
          </p>

          <p className="compliance__sidebar-action-meta">
            {nextUp.frameworkName}
            {' · '}
            {nextUp.requirement.next_due_date &&
            nextUp.requirement.next_due_date < todayIso
              ? 'Overdue'
              : 'Due'}{' '}
            {formatShort(nextUp.requirement.next_due_date ?? '')}
          </p>

          <button
            type="button"
            className="compliance__sidebar-action-link"
            onClick={() => openRequirement(nextUp)}
          >
            Open requirement
          </button>
        </div>
      ) : (
        <div className="compliance__sidebar-panel">
          <span className="kicker">Next action</span>
          <p className="compliance__sidebar-action-meta">
            Nothing due. All clear.
          </p>
        </div>
      )}
    </aside>
  );
}

function SidebarItem({
  item,
  onOpen,
}: {
  item: DueItem;
  onOpen: () => void;
}) {
  return (
    <li className="compliance__sidebar-list-item">
      <button
        type="button"
        className="compliance__sidebar-list-button"
        onClick={onOpen}
      >
        <span className="compliance__sidebar-list-title">
          {item.requirement.requirement_title}
        </span>

        <span className="compliance__sidebar-action-meta">
          {item.frameworkName}
        </span>
      </button>
    </li>
  );
}