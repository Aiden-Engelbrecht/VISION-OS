# MVP Progress Tracker

## Phase 1 — Compliance Intelligence Foundation ✅

**Database:**
- [x] `compliance_framework_template` table
- [x] `compliance_framework_template_version` table with review gating
- [x] `compliance_requirement_template` table with citations
- [x] `template_version_id` on `compliance_framework`
- [x] `source_template_requirement_id` on `compliance_requirement`
- [x] `compliance_intelligence` dispatcher function
- [x] RLS enabled; direct table access revoked

**Seeded (all drafts):**
- [x] King IV — 17 principles
- [x] COBIT 2019 — 40 objectives
- [x] CIPC — 7 obligations
- [x] POPIA — 12 conditions and registrations
- [x] B-BBEE — 7 elements and classifications
- [x] SARS Employer Tax — 9 obligations
- [x] Skills Development Act — 6 duties
- [x] **Total: 98 seeded requirement drafts with citations**

**Backend:**
- [x] `/api/compliance-intelligence/catalogue`
- [x] `/api/compliance-intelligence/templates/:id/preview`
- [x] `/api/compliance-intelligence/templates/:id/adopt`
- [x] `/api/compliance-intelligence/templates/:id/verify`

**Frontend:**
- [x] `complianceIntelligenceApi.ts` with Zod validation

**Documentation:**
- [x] `docs/compliance-intelligence.md`
- [x] `docs/mvp-progress.md`
- [x] `docs/outstanding-work.md`

## Phase 2 — THE NERVE Frontend ⏳

- [ ] Regulator grid with compliance scores
- [ ] Framework detail with Kaizen roadmap
- [ ] Framework adoption UI
- [ ] Verification workflow UI
- [ ] Filter and search
- [ ] Source citation display
- [ ] Evidence attachment per requirement

## Phase 3 — Evaluation Engine ⏳

- [ ] Data-source requirement definitions
- [ ] Automatic re-evaluation
- [ ] Compliance score aggregation

## Phase 4 — Document Linking ⏳

- [ ] Framework version upload workflow
- [ ] Evidence-to-requirement linking UI

## Phase 5 — AI Assistant ⏳

- [ ] Grounded AI answers using evaluation results
- [ ] Kaizen roadmap suggestions
- [ ] Graceful handling of credit exhaustion