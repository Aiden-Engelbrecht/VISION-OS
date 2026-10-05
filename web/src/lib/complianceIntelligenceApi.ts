import { z } from 'zod';
import { supabase } from './supabase';

const templateSchema = z.object({
  framework_template_id: z.number().int().positive(),
  framework_code: z.string(),
  framework_name: z.string(),
  authority: z.string(),
  framework_type: z.enum([
    'statutory',
    'voluntary',
    'standard',
    'governance_code',
  ]),
  jurisdiction: z.literal('ZA'),
  description: z.string(),
  applicability_notes: z.string(),
  version_id: z.number().int().positive(),
  version_label: z.string(),
  effective_date: z.string().nullable(),
  source_document_url: z.string().url(),
  source_citation: z.string(),
  requirements_count: z.number().int().nonnegative(),
  already_adopted: z.boolean(),
  adopted_framework_id: z.number().int().positive().nullable(),
  compliant_count: z.number().int().nonnegative(),
});

const catalogueSchema = z.object({
  templates: z.array(templateSchema),
});

const draftTemplateSchema = templateSchema.extend({
  review_status: z.enum(['draft', 'verified', 'retired']),
  is_current: z.boolean(),
});

const draftCatalogueSchema = z.object({
  templates: z.array(draftTemplateSchema),
});

const previewSchema = z.object({
  template: z.object({
    framework_template_id: z.number().int().positive(),
    framework_code: z.string(),
    framework_name: z.string(),
    authority: z.string(),
    framework_type: z.enum([
      'statutory',
      'voluntary',
      'standard',
      'governance_code',
    ]),
    jurisdiction: z.literal('ZA'),
    description: z.string(),
    applicability_notes: z.string(),
    version_id: z.number().int().positive(),
    version_label: z.string(),
    effective_date: z.string().nullable(),
    source_document_url: z.string().url(),
    source_citation: z.string(),
    review_status: z.enum(['draft', 'verified', 'retired']),
    requirements: z.array(
      z.object({
        requirement_template_id: z.number().int().positive(),
        requirement_code: z.string(),
        requirement_title: z.string(),
        description: z.string(),
        frequency: z.string().nullable(),
        priority: z.enum(['low', 'medium', 'high', 'critical']),
        source_section: z.string().nullable(),
        source_citation: z.string(),
        source_url: z.string().url(),
        evaluation_type: z.enum([
          'manual',
          'evidence',
          'manual_evidence',
        ]),
        applicability_notes: z.string().nullable(),
      }),
    ),
  }),
});

const requirementComplianceSchema = z.object({
  requirement_id: z.number().int().positive(),
  requirement_title: z.string(),
  description: z.string(),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  frequency: z.string().nullable(),
  next_due_date: z.string().nullable(),
  source_citation: z.string(),
  source_section: z.string().nullable(),
  source_url: z.string().nullable(),
  evaluation_type: z.enum([
    'manual',
    'evidence',
    'manual_evidence',
  ]),
  latest_status: z
    .enum(['compliant', 'partially_compliant', 'non_compliant'])
    .nullable(),
  latest_score: z.number().nullable(),
  last_assessed_at: z.string().nullable(),
});

const frameworkComplianceSchema = z.object({
  framework: z.object({
    framework_id: z.number().int().positive(),
    business_id: z.number().int().positive(),
    framework_name: z.string(),
    authority: z.string().nullable(),
    description: z.string().nullable(),
    is_active: z.boolean(),
    template_version_id: z.number().int().positive().nullable(),
  }),
  compliance_score: z.number().min(0).max(100),
  compliant_count: z.number().int().nonnegative(),
  total_count: z.number().int().nonnegative(),
  requirements: z.array(requirementComplianceSchema),
});

const adoptionSchema = z.object({
  framework: z.object({
    framework_id: z.number().int().positive(),
    business_id: z.number().int().positive(),
    framework_name: z.string(),
    authority: z.string().nullable(),
    description: z.string().nullable(),
    template_version_id: z.number().int().positive(),
  }),
  requirements_added: z.number().int().nonnegative(),
});

const unadoptionSchema = z.object({
  framework: z.object({
    framework_id: z.number().int().positive(),
  }),
});

export type FrameworkTemplate = z.infer<
  typeof templateSchema
>;

export type DraftFrameworkTemplate = z.infer<
  typeof draftTemplateSchema
>;

export type FrameworkPreview = z.infer<
  typeof previewSchema
>['template'];

export type RequirementPreview =
  FrameworkPreview['requirements'][number];

export type RequirementCompliance = z.infer<
  typeof requirementComplianceSchema
>;

export type FrameworkCompliance = z.infer<
  typeof frameworkComplianceSchema
>;

export type FrameworkAdoption = z.infer<
  typeof adoptionSchema
>;

export class ComplianceIntelligenceApiError extends Error {
  readonly status: number;

  constructor(
    status: number,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message);
    this.name = 'ComplianceIntelligenceApiError';
    this.status = status;

    if (options?.cause !== undefined) {
      Object.defineProperty(this, 'cause', {
        value: options.cause,
        writable: true,
        configurable: true,
        enumerable: false,
      });
    }
  }
}

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  );
}

async function request(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    signal?: AbortSignal;
  } = {},
): Promise<unknown> {
  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new ComplianceIntelligenceApiError(
      401,
      'Please sign in again.',
      error ? { cause: error } : undefined,
    );
  }

  const method = options.method ?? 'GET';

  let response: Response;

  try {
    response = await fetch(
      `/api/compliance-intelligence${path}`,
      {
        method,
        signal: options.signal,
        headers: {
          Authorization:
            `Bearer ${data.session.access_token}`,
          ...(method === 'POST'
            ? { 'Content-Type': 'application/json' }
            : {}),
        },
        ...(method === 'POST' ? { body: '{}' } : {}),
      },
    );
  } catch (cause) {
    if (options.signal?.aborted) throw cause;

    throw new ComplianceIntelligenceApiError(
      0,
      'Cannot reach the backend. Check that the API server is running.',
      { cause },
    );
  }

  const body: unknown = await response
    .json()
    .catch(() => null);

  if (!response.ok) {
    const message =
      isObject(body) && typeof body.error === 'string'
        ? body.error
        : `Request failed (${response.status}).`;

    throw new ComplianceIntelligenceApiError(
      response.status,
      message,
    );
  }

  return body;
}

export async function getFrameworkCatalogue(
  signal?: AbortSignal,
): Promise<{ templates: FrameworkTemplate[] }> {
  const result = await request('/catalogue', { signal });
  const parsed = catalogueSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The framework catalogue returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export async function getDraftCatalogue(
  signal?: AbortSignal,
): Promise<{ templates: DraftFrameworkTemplate[] }> {
  const result = await request('/catalogue/drafts', { signal });
  const parsed = draftCatalogueSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The draft catalogue returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export async function getFrameworkPreview(
  versionId: number,
  signal?: AbortSignal,
): Promise<FrameworkPreview> {
  if (!Number.isSafeInteger(versionId) || versionId < 1) {
    throw new ComplianceIntelligenceApiError(
      400,
      'Invalid framework version ID.',
    );
  }

  const result = await request(
    `/templates/${versionId}/preview`,
    { signal },
  );

  const parsed = previewSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The framework preview returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data.template;
}

export async function getFrameworkCompliance(
  frameworkId: number,
  signal?: AbortSignal,
): Promise<FrameworkCompliance> {
  if (!Number.isSafeInteger(frameworkId) || frameworkId < 1) {
    throw new ComplianceIntelligenceApiError(
      400,
      'Invalid framework ID.',
    );
  }

  const result = await request(
    `/frameworks/${frameworkId}/compliance`,
    { signal },
  );

  const parsed = frameworkComplianceSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The framework compliance response was unexpected.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export async function adoptFrameworkTemplate(
  versionId: number,
): Promise<FrameworkAdoption> {
  if (!Number.isSafeInteger(versionId) || versionId < 1) {
    throw new ComplianceIntelligenceApiError(
      400,
      'Invalid framework version ID.',
    );
  }

  const result = await request(
    `/templates/${versionId}/adopt`,
    { method: 'POST' },
  );

  const parsed = adoptionSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The framework adoption returned an unexpected response.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

export async function unadoptFrameworkTemplate(
  versionId: number,
): Promise<{ framework: { framework_id: number } }> {
  if (!Number.isSafeInteger(versionId) || versionId < 1) {
    throw new ComplianceIntelligenceApiError(
      400,
      'Invalid framework version ID.',
    );
  }

  const result = await request(
    `/templates/${versionId}/unadopt`,
    { method: 'POST' },
  );

  const parsed = unadoptionSchema.safeParse(result);

  if (!parsed.success) {
    throw new ComplianceIntelligenceApiError(
      502,
      'The unadopt response was unexpected.',
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

// Development-only helper. Marks a draft version as verified.
export async function verifyFrameworkVersion(
  versionId: number,
): Promise<void> {
  if (!Number.isSafeInteger(versionId) || versionId < 1) {
    throw new ComplianceIntelligenceApiError(
      400,
      'Invalid framework version ID.',
    );
  }

  await request(`/templates/${versionId}/verify`, {
    method: 'POST',
  });
}