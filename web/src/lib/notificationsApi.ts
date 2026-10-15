import * as z from 'zod';

import { supabase } from './supabase';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();

export const NotificationCategorySchema = z.enum([
  'compliance',
  'actions',
  'projects',
  'finance',
  'crm',
  'administration',
  'verification',
  'system',
]);

export type NotificationCategory = z.infer<
  typeof NotificationCategorySchema
>;

export const NotificationSeveritySchema = z.enum([
  'info',
  'attention',
  'critical',
]);

export type NotificationSeverity = z.infer<
  typeof NotificationSeveritySchema
>;

export const NotificationEntitySchema = z.enum([
  'compliance_requirement',
  'corrective_action',
  'project',
  'task',
  'financial_transaction',
  'customer',
  'system_user',
  'verification_submission',
  'verification_corrective_action',
]);

export const NotificationStageSchema = z.enum([
  'upcoming',
  'due',
  'overdue',
]);

export const AppNotificationSchema = z.object({
  notification_id: id,
  notification_type: z.string(),
  category: NotificationCategorySchema,
  severity: NotificationSeveritySchema,
  title: z.string(),
  message: z.string(),
  is_read: z.boolean(),
  read_at: z.string().nullable(),
  sent_at: z.string(),
  entity_name: NotificationEntitySchema,
  entity_id: id,
  action_path: z
    .string()
    .startsWith('/')
    .nullable(),
  due_date: z.string().nullable(),
  reminder_stage:
    NotificationStageSchema.nullable(),
});

export type AppNotification = z.infer<
  typeof AppNotificationSchema
>;

const PaginationSchema = z.object({
  limit: z.number().int().min(1).max(50),
  offset: count,
  total: count,
});

export const NotificationListSchema = z.object({
  notifications: z.array(AppNotificationSchema),
  pagination: PaginationSchema,
  unread_count: count,
});

export type NotificationList = z.infer<
  typeof NotificationListSchema
>;

const NotificationResultSchema = z.object({
  notification: AppNotificationSchema,
});

const UnreadCountSchema = z.object({
  unread_count: count,
});

const ReadAllResultSchema = z.object({
  updated: count,
});

export type NotificationStatus =
  | 'all'
  | 'unread';

type RequestOptions = {
  method?: 'GET' | 'PATCH' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
};

export class NotificationsApiError extends Error {
  status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.status = status;
  }
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error || !data.session) {
    throw new NotificationsApiError(
      401,
      'Please sign out and sign in again.',
      error ? { cause: error } : undefined,
    );
  }

  let response: Response;

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      signal: options.signal,
      cache: 'no-store',
      headers: {
        Authorization:
          `Bearer ${data.session.access_token}`,
        ...(options.body !== undefined
          ? {
              'Content-Type':
                'application/json',
            }
          : {}),
      },
      body:
        options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
    });
  } catch (cause) {
    if (options.signal?.aborted) {
      throw cause;
    }

    throw new NotificationsApiError(
      0,
      'Cannot reach the notification service.',
      { cause },
    );
  }

  const payload: unknown = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    const parsed = z
      .object({ error: z.string() })
      .safeParse(payload);

    throw new NotificationsApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : 'The notification request failed.',
    );
  }

  const parsed = schema.safeParse(payload);

  if (!parsed.success) {
    throw new NotificationsApiError(
      0,
      'The notification service returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export async function listNotifications({
  status,
  category,
  limit = 20,
  offset = 0,
  signal,
}: {
  status: NotificationStatus;
  category?: NotificationCategory;
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}): Promise<NotificationList> {
  const params = new URLSearchParams();

  params.set('status', status);
  params.set('limit', String(limit));
  params.set('offset', String(offset));

  if (category) {
    params.set('category', category);
  }

  return request(
    `/api/notifications?${params.toString()}`,
    NotificationListSchema,
    { signal },
  );
}

export async function getUnreadCount(
  signal?: AbortSignal,
): Promise<number> {
  const result = await request(
    '/api/notifications/unread-count',
    UnreadCountSchema,
    { signal },
  );

  return result.unread_count;
}

export async function setNotificationRead(
  notificationId: number,
  isRead: boolean,
): Promise<AppNotification> {
  const result = await request(
    `/api/notifications/${notificationId}`,
    NotificationResultSchema,
    {
      method: 'PATCH',
      body: {
        is_read: isRead,
      },
    },
  );

  return result.notification;
}

export async function markAllNotificationsRead():
Promise<number> {
  const result = await request(
    '/api/notifications/read-all',
    ReadAllResultSchema,
    {
      method: 'POST',
      body: {},
    },
  );

  return result.updated;
}