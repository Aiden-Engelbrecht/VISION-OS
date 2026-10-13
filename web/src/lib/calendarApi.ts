import { z } from 'zod';

import { supabase } from './supabase';

const id = z.number().int().positive();

const timestamp = z.string().refine(
  (value) => Number.isFinite(Date.parse(value)),
  'Invalid timestamp',
);

export const calendarEventSchema = z.object({
  event_id: id,
  business_id: id,
  created_by: id,
  assigned_user_id: id,
  title: z.string(),
  description: z.string().nullable(),
  event_date: z.string(),
  is_all_day: z.boolean(),
  start_time: z.string().nullable(),
  end_time: z.string().nullable(),
  is_complete: z.boolean(),
  revision: id,
  created_at: timestamp,
  updated_at: timestamp,
  created_by_name: z.string().nullable().optional(),
  assigned_user_name: z.string().nullable().optional(),
});

export type CalendarEvent = z.infer<typeof calendarEventSchema>;

export const calendarListSchema = z.object({
  events: z.array(calendarEventSchema),
});

export const calendarMutationSchema = z.object({
  event: calendarEventSchema,
});

export const calendarDeleteSchema = z.object({
  deleted: z.literal(true),
});

export class CalendarApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CalendarApiError';
    this.status = status;
  }
}

async function call(
  operation: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new CalendarApiError(401, 'Please sign in again.');
  }

  const response = await fetch('/api/calendar/rpc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ operation, input }),
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = z
      .object({ error: z.string() })
      .safeParse(payload);

    throw new CalendarApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : `Request failed (${response.status}).`,
    );
  }

  return payload;
}

function parseMutation(
  raw: unknown,
  message: string,
): CalendarEvent {
  const parsed = calendarMutationSchema.safeParse(raw);

  if (!parsed.success) {
    throw new CalendarApiError(502, message);
  }

  return parsed.data.event;
}

export async function listCalendarEvents(
  from: string,
  to: string,
): Promise<CalendarEvent[]> {
  const raw = await call('list', {
    from_date: from,
    to_date: to,
  });

  const parsed = calendarListSchema.safeParse(raw);

  if (!parsed.success) {
    throw new CalendarApiError(
      502,
      'Unexpected calendar response.',
    );
  }

  return parsed.data.events;
}

export type CreateEventInput = {
  title: string;
  description: string | null;
  event_date: string;
  is_all_day: boolean;
  start_time: string | null;
  end_time: string | null;
  assigned_user_id: number;
};

export async function createCalendarEvent(
  input: CreateEventInput,
): Promise<CalendarEvent> {
  const raw = await call('create', input);

  return parseMutation(raw, 'Unexpected create response.');
}

export async function updateCalendarEvent(
  eventId: number,
  expectedRevision: number,
  input: CreateEventInput,
): Promise<CalendarEvent> {
  const raw = await call('update', {
    id: eventId,
    expected_revision: expectedRevision,
    ...input,
  });

  return parseMutation(raw, 'Unexpected update response.');
}

export async function setCalendarEventComplete(
  eventId: number,
  expectedRevision: number,
  isComplete: boolean,
): Promise<CalendarEvent> {
  const raw = await call('toggle_complete', {
    id: eventId,
    expected_revision: expectedRevision,
    is_complete: isComplete,
  });

  return parseMutation(
    raw,
    'Unexpected completion response.',
  );
}

export async function deleteCalendarEvent(
  eventId: number,
): Promise<void> {
  const raw = await call('delete', { id: eventId });

  const parsed = calendarDeleteSchema.safeParse(raw);

  if (!parsed.success) {
    throw new CalendarApiError(
      502,
      'Unexpected delete response.',
    );
  }
}