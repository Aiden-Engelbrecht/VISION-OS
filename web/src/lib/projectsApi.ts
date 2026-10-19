import * as z from 'zod';

import { supabase } from './supabase';

export const PM_BASE =
  '/api/project-workspace';

export const projectTypes = [
  'internal',
  'client',
] as const;

export const projectStatuses = [
  'planned',
  'active',
  'on_hold',
  'completed',
  'archived',
] as const;

export const taskStatuses = [
  'todo',
  'in_progress',
  'in_review',
  'done',
  'cancelled',
] as const;

export const priorities = [
  'low',
  'medium',
  'high',
  'urgent',
] as const;

export function label(
  value: string,
): string {
  return value
    .split('_')
    .map(
      (part) =>
        part.charAt(0).toUpperCase() +
        part.slice(1),
    )
    .join(' ');
}

const Id =
  z.number().int().positive();

const Count =
  z.number().int().nonnegative();

export const PaginationSchema =
  z.object({
    limit: z.number().int().min(1).max(100),
    offset: Count,
    total: Count,
  });

export const ProjectClientSchema =
  z.object({
    customer_id: Id,
    customer_name: z.string(),
    contact_person: z.string().nullable(),
    is_active: z.boolean(),
  });

export const ProjectClientListSchema =
  z.object({
    clients: z.array(ProjectClientSchema),
    pagination: PaginationSchema,
  });

export const ProjectSchema =
  z.object({
    project_id: Id,
    business_id: Id,
    project_name: z.string(),
    description: z.string().nullable(),
    project_type:
      z.enum(projectTypes),
    customer_id: Id.nullable(),
    customer_name: z.string().nullable(),
    start_date: z.string().nullable(),
    end_date: z.string().nullable(),

    // Staff responses deliberately omit the budget.
    budget: z.number().nullable().optional(),

    status: z.enum(projectStatuses),
    revision: Id,
    created_at: z.string(),
    updated_at: z.string(),
  });

export const TaskSchema =
  z.object({
    task_id: Id,
    business_id: Id,
    project_id: Id,
    assigned_user_id: Id.nullable(),
    task_title: z.string(),
    description: z.string().nullable(),
    priority: z.enum(priorities),
    status: z.enum(taskStatuses),
    start_date: z.string().nullable(),
    due_date: z.string().nullable(),
    completed_at: z.string().nullable(),
    sort_order: Count,
    estimated_minutes: Id.nullable(),
    revision: Id,
    created_at: z.string(),
    updated_at: z.string(),
  });

export const TaskReadSchema =
  TaskSchema.extend({
    project_name: z.string(),
    project_status:
      z.enum(projectStatuses),
    assignee_name: z.string().nullable(),
    blocked: z.boolean(),
    overdue: z.boolean(),
  });

export const ProjectListSchema =
  z.object({
    projects: z.array(ProjectSchema),
    pagination: PaginationSchema,
  });

export const ProjectResultSchema =
  z.object({
    project: ProjectSchema,
  });

export const ProjectDetailSchema =
  ProjectResultSchema.extend({
    summary: z.object({
      total: Count,
      done: Count,
      cancelled: Count,
      open: Count,
      blocked: Count,
      overdue: Count,
    }),

    summary_scope: z.enum([
      'project',
      'assigned_tasks',
    ]),
  });

export const TaskListSchema =
  z.object({
    tasks: z.array(TaskReadSchema),
    pagination: PaginationSchema,
  });

export const TaskResultSchema =
  z.object({
    task: TaskSchema,
  });

export const TaskDetailSchema =
  z.object({
    task: TaskReadSchema,
  });

export const DependencySchema =
  z.object({
    dependency_id: Id,
    business_id: Id,
    project_id: Id,
    dependent_task_id: Id,
    prerequisite_task_id: Id,
    dependency_type:
      z.literal('finish_to_start'),
    created_at: z.string(),
  });

export const DependencyListSchema =
  z.object({
    dependencies: z.array(
      DependencySchema.extend({
        task_title: z.string(),
        status: z.enum(taskStatuses),
      }),
    ),

    pagination: PaginationSchema,
  });

export const DependencyResultSchema =
  z.object({
    dependency: DependencySchema,
    task: TaskSchema,
  });

export const DependencyRemoveSchema =
  z.object({
    removed: z.literal(true),
    task: TaskSchema,
  });

export const TimeEntrySchema =
  z.object({
    time_entry_id: Id,
    business_id: Id,
    task_id: Id,
    user_id: Id,
    start_time: z.string(),
    end_time: z.string().nullable(),
    activity: z.string(),
    voided_at: z.string().nullable(),
    revision: Id,
    created_at: z.string(),
    updated_at: z.string(),
  });

export const TimeResultSchema =
  z.object({
    entry: TimeEntrySchema,
    already_running:
      z.boolean().optional(),
  });

export const TimeReadSchema =
  TimeEntrySchema.extend({
    task_title: z.string(),
    project_id: Id,
    project_name: z.string(),
    user_name: z.string(),
    duration_seconds:
      z.number().nonnegative(),
  });

export const TimeListSchema =
  z.object({
    entries: z.array(TimeReadSchema),
    pagination: PaginationSchema,
  });

export const MemberListSchema =
  z.object({
    business_id: Id,

    members: z.array(
      z.object({
        user_id: Id,
        first_name: z.string(),
        last_name: z.string(),
        email: z.string(),
        is_active: z.boolean(),
      }),
    ),

    pagination: PaginationSchema,
  });

export const OverviewSchema =
  z.object({
    business_id: Id,
    as_of_date: z.string(),
    timezone: z.string(),

    task_scope: z.enum([
      'business',
      'assigned_tasks',
    ]),

    tasks: z.object({
      total: Count,
      todo: Count,
      in_progress: Count,
      in_review: Count,
      done: Count,
      cancelled: Count,
      blocked: Count,
      overdue: Count,
    }),

    finished_time_seconds:
      z.number().nonnegative(),

    time_scope: z.enum([
      'business_history',
      'own_history',
    ]),
  });

export const AuditListSchema =
  z.object({
    events: z.array(
      z.object({
        audit_log_id: z.string(),

        entity_name: z.enum([
          'project',
          'task',
          'task_dependency',
          'time_entry',
        ]),

        entity_id: z.string(),

        action: z.enum([
          'CREATE',
          'UPDATE',
          'DELETE',
        ]),

        description:
          z.string().nullable(),

        actor_name:
          z.string().nullable(),

        action_date: z.string(),
      }),
    ),

    pagination: PaginationSchema,
  });

export type Project =
  z.infer<typeof ProjectSchema>;

export type ProjectClient =
  z.infer<typeof ProjectClientSchema>;

export type Task =
  z.infer<typeof TaskReadSchema>;

export type TimeEntry =
  z.infer<typeof TimeReadSchema>;

export type Pagination =
  z.infer<typeof PaginationSchema>;

export class ProjectApiError
  extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProjectApiError';
    this.status = status;
  }
}

export function errorMessage(
  error: unknown,
): string {
  return error instanceof Error
    ? error.message
    : 'The request could not be completed.';
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: Record<string, unknown>;
  signal?: AbortSignal;
};

export async function pmRequest<
  S extends z.ZodType
>(
  path: string,
  schema: S,
  options: RequestOptions = {},
): Promise<z.output<S>> {
  const { data, error } =
    await supabase.auth.getSession();

  if (error) {
    throw new ProjectApiError(
      401,
      'Could not read your session. Sign in again.',
      {
        cause: error,
      },
    );
  }

  if (!data.session) {
    throw new ProjectApiError(
      401,
      'Please sign in again.',
    );
  }

  let response: Response;

  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      cache: 'no-store',
      signal: options.signal,

      headers: {
        Authorization:
          `Bearer ${data.session.access_token}`,

        ...(options.body === undefined
          ? {}
          : {
              'Content-Type':
                'application/json',
            }),
      },

      ...(options.body === undefined
        ? {}
        : {
            body:
              JSON.stringify(options.body),
          }),
    });
  } catch (caught) {
    if (options.signal?.aborted) {
      throw caught;
    }

    throw new ProjectApiError(
      0,
      'Could not reach the backend. Check your connection and try refreshing.',
      {
        cause: caught,
      },
    );
  }

  const body: unknown =
    await response
      .json()
      .catch(() => null);

  if (!response.ok) {
    const parsed =
      z.object({
        error: z.string(),
      }).safeParse(body);

    throw new ProjectApiError(
      response.status,
      parsed.success
        ? parsed.data.error
        : response.status === 401
          ? 'Please sign in again.'
          : response.status === 403
            ? 'You do not have permission for this action.'
            : `Request failed (${response.status}).`,
    );
  }

  const parsed =
    schema.safeParse(body);

  if (!parsed.success) {
    console.error(
      'Projects response mismatch:\n' +
        JSON.stringify(
          {
            path,
            issues:
              parsed.error.issues,
          },
          null,
          2,
        ),
    );

    throw new ProjectApiError(
      0,
      'The server returned an unexpected response. Refresh and check saved data before repeating a write.',
      {
        cause: parsed.error,
      },
    );
  }

  return parsed.data;
}

export function pmQuery(
  path: string,
  values: Record<
    string,
    string | number | undefined
  >,
): string {
  const params =
    new URLSearchParams();

  for (
    const [key, value]
    of Object.entries(values)
  ) {
    if (
      value !== undefined &&
      value !== ''
    ) {
      params.set(
        key,
        String(value),
      );
    }
  }

  return params.size
    ? `${path}?${params.toString()}`
    : path;
}

export function projectClosed(
  status: string,
): boolean {
  return (
    status === 'completed' ||
    status === 'archived'
  );
}

export function canChangeTask(
  task: Task,
  permissions: string[],
  currentUserId: number,
): boolean {
  if (
    projectClosed(task.project_status)
  ) {
    return false;
  }

  if (
    permissions.includes(
      'projects.manage',
    )
  ) {
    return true;
  }

  return (
    permissions.includes(
      'tasks.update_assigned',
    ) &&
    task.assigned_user_id ===
      currentUserId &&
    task.status !== 'done' &&
    task.status !== 'cancelled'
  );
}

export function duration(
  seconds: number,
): string {
  const whole =
    Math.max(
      0,
      Math.floor(seconds),
    );

  const hours =
    Math.floor(whole / 3600);

  const minutes =
    Math.floor(
      (whole % 3600) / 60,
    );

  const remainder =
    whole % 60;

  return (
    `${hours}h ` +
    `${minutes}m ` +
    `${remainder}s`
  );
}