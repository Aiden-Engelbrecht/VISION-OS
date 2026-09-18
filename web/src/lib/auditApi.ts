import { supabase } from './supabase';

export const auditEntities = [
  'compliance_framework',
  'compliance_requirement',
  'compliance_check',
  'corrective_action',
  'document',
  'automation_rule',
] as const;

export type AuditEntity =
  typeof auditEntities[number];

export const auditOperations = [
  'CREATE',
  'UPDATE',
  'DELETE',
] as const;

export type AuditOperation = (typeof auditOperations)[number];

export type AuditEvent = {
  audit_log_id: string;
  business_id: number;
  user_id: number | null;
  actor_name: string | null;
  action: AuditOperation;
  entity_name: AuditEntity;
  entity_id: string;
  description: string;
  ip_address: string | null;
  action_date: string;
};

export type AuditResponse = {
  events: AuditEvent[];
  pagination: {
    limit: number;
    offset: number;
    total: number;
  };
};

export type AuditFilters = {
  entityName: AuditEntity | '';
  entityId: string;
  action: AuditOperation | '';
};

export const emptyAuditFilters: AuditFilters = {
  entityName: '',
  entityId: '',
  action: '',
};

export const auditEntityLabels: Record<
  AuditEntity,
  string
> = {
  compliance_framework: 'Framework',
  compliance_requirement: 'Requirement',
  compliance_check: 'Assessment',
  corrective_action: 'Corrective action',
  document: 'Evidence document',
  automation_rule: 'Reminder rule',
};

export function auditQuery(filters: AuditFilters, offset: number) {
  const query = new URLSearchParams({
    limit: '10',
    offset: String(offset),
  });

  if (filters.entityName) {
    query.set('entity_name', filters.entityName);
  }

  if (filters.entityId) {
    query.set('entity_id', filters.entityId);
  }

  if (filters.action) {
    query.set('action', filters.action);
  }

  return query.toString();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value);
}

function isAuditEvent(value: unknown): value is AuditEvent {
  if (!isObject(value)) return false;

  return (
    typeof value.audit_log_id === 'string' &&
    /^\d+$/.test(value.audit_log_id) &&
    typeof value.business_id === 'number' &&
    Number.isInteger(value.business_id) &&
    (
      value.user_id === null ||
      (
        typeof value.user_id === 'number' &&
        Number.isInteger(value.user_id)
      )
    ) &&
    (value.actor_name === null || typeof value.actor_name === 'string') &&
    typeof value.action === 'string' &&
    auditOperations.includes(value.action as AuditOperation) &&
    typeof value.entity_name === 'string' &&
    auditEntities.includes(value.entity_name as AuditEntity) &&
    typeof value.entity_id === 'string' &&
    typeof value.description === 'string' &&
    (value.ip_address === null || typeof value.ip_address === 'string') &&
    typeof value.action_date === 'string' &&
    !Number.isNaN(Date.parse(value.action_date))
  );
}

export async function getAuditEvents(
  query: string,
  businessId: number,
  signal?: AbortSignal,
): Promise<AuditResponse> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new Error('Your session has ended. Please sign in again.');
  }

  let response: Response;

  try {
    response = await fetch(`/api/compliance-workspace/audit?${query}`, {
      signal,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
      },
    });
  } catch (error) {
  if (signal?.aborted) throw error;

  throw new Error(
    'Cannot reach the backend. Check that Express is running, then retry.',
    { cause: error },
  );
}

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        'Your session was rejected. Please sign out and sign in again.',
      );
    }

    if (response.status === 403) {
      throw new Error(
        'Audit access is unavailable. Your permissions or account status may have changed.',
      );
    }

    if (response.status === 404) {
      throw new Error(
        'The audit endpoint is unavailable. Confirm the latest backend is running.',
      );
    }

    if (
      response.status === 400 &&
      isObject(result) &&
      typeof result.error === 'string'
    ) {
      throw new Error(result.error);
    }

    throw new Error('The server could not load audit events.');
  }

  if (
    !isObject(result) ||
    !Array.isArray(result.events) ||
    !result.events.every(isAuditEvent) ||
    !isObject(result.pagination)
  ) {
    throw new Error('The backend returned unexpected audit data.');
  }

  const { limit, offset, total } = result.pagination;
  const requested = new URLSearchParams(query);

  if (
    limit !== 10 ||
    typeof offset !== 'number' ||
    !Number.isInteger(offset) ||
    offset !== Number(requested.get('offset')) ||
    typeof total !== 'number' ||
    !Number.isInteger(total) ||
    total < 0 ||
    result.events.some((event) => event.business_id !== businessId)
  ) {
    throw new Error('The backend returned unexpected audit pagination or business data.');
  }

  return {
    events: result.events,
    pagination: { limit, offset, total },
  };
}