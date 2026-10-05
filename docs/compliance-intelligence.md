# VISION-OS Compliance Intelligence — Phase 1

## Purpose

Provides a reviewed, business-independent catalogue of compliance and
governance frameworks that a business can adopt into its own compliance
workspace.

The catalogue is shared reference data. An adopted framework and its
requirements are business-owned records with citations preserved.

## Architecture

### Two layers

**Catalogue layer** (`compliance_framework_template*`):
- Global, business-independent
- Populated by VISION-OS, not by users
- Versioned with `review_status` gates
- Invisible to clients except through a database function

**Adopted layer** (existing `compliance_framework` / `compliance_requirement`):
- Business-owned
- Created when a user adopts a catalogue version
- Preserves `source_citation`, `source_section`, `source_url` from the template
- Tracks which template version was adopted via `template_version_id`

### Security

- Template tables have RLS enabled.
- Direct access from `anon` and `authenticated` is revoked.
- Only the `compliance_intelligence` database function can read or
  write templates. It checks `compliance.frameworks.read` and
  `compliance.frameworks.manage` on every call.
- The business ID is derived from the authenticated user, never
  supplied by the client.
- Adopting the same template version twice in the same business is
  blocked by a unique index.

## Review workflow

Every template version starts in `draft` with `is_current = false`.
A version becomes adoptable only after:

1. Source document URL and citation have been verified.
2. Requirement summaries have been reviewed against the source.
3. Applicable entity types and registrations are documented in
   `applicability_notes`.
4. Content reuse rights have been checked and recorded via
   `content_rights_reviewed = true`.
5. At least one active requirement template exists.

The `template.verify` operation performs these checks and, when
successful, promotes the version and retires the previous current
version for that framework.

## Framework status and applicability

| Framework | Type | Applicability |
|---|---|---|
| King IV | governance_code | Voluntary. Some practices may be required by other rules. |
| COBIT 2019 | standard | Voluntary. Published by ISACA; check reuse rights. |
| CIPC Company Obligations | statutory | Registered companies and close corporations only. |
| POPIA | statutory | Anyone processing personal information. |
| B-BBEE Codes | statutory | Depends on turnover, sector, and entity type. |
| SARS Employer Tax | statutory | Depends on employer registrations and payroll. |
| Skills Development Act | statutory | Learnerships and SETA duties. Separate from SDL levy. |

The catalogue must not present every framework as mandatory for every
business.

## Evidence

VISION-OS already stores each evidence document with `business_id` and
`requirement_id`. Documents are uploaded and read through the existing
`/api/compliance-workspace/documents` endpoints.

Phase 1 does **not** introduce a second evidence table or a second
document API. A document linked to a requirement is supporting
evidence — it is **not** an automatic compliance determination. A
human must assess whether the evidence meets the requirement.

## Assessment vs certification

Every assessment in VISION-OS is an internal operational indicator. It
is not a legal opinion, a certification, or an assurance that a
requirement has been satisfied. The catalogue provides the structure;
the business provides the evidence; the assessment records the
judgement.

## Limitations

- Requirements are summaries, not the source documents themselves.
- Data-based evaluation is deferred to Phase 3.
- Automatic detection of source-document updates is not implemented.
- Framework adoption requires an already-verified version.

## Development operations

`POST /api/compliance-intelligence/templates/:versionId/verify` promotes
a draft to verified. It requires `compliance.frameworks.manage`. In
production this should be restricted further (admin-only); for the IT
project it is available to any user with the manage permission.

## How to publish a framework

1. Review the seeded requirement drafts against the source document.
2. Fix any incorrect summaries via SQL (the reviewer owns the
   database row).
3. Mark `content_rights_reviewed = true` on the version.
4. Call `template.verify` from the UI or via the API.
5. The framework becomes visible in the adopter catalogue.

## Progress tracking

See `docs/mvp-progress.md` and `docs/outstanding-work.md`.