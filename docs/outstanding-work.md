# Outstanding Work for Full-Scale Implementation

## Immediately after Phase 1

- [ ] Review every seeded requirement against the source document
- [ ] Fix any requirement summaries that need clarification
- [ ] Verify content reuse rights for COBIT (ISACA) and King IV (IoDSA)
- [ ] Publish CIPC, POPIA, and SARS first — they are short and clear
- [ ] Leave King IV, COBIT, B-BBEE, and SDA as drafts until fully reviewed

## Phase 2 — THE NERVE UI

- [ ] Regulator grid (POPIA / SARS / CIPC / UIF / PAYE / B-BBEE / King IV / COBIT)
- [ ] Per-framework compliance score
- [ ] Kaizen roadmap ordered by prerequisite
- [ ] Re-run check button
- [ ] Mark resolved action
- [ ] Link evidence document to requirement
- [ ] Framework adoption flow
- [ ] Preview for draft versions (developer mode)

## Phase 3 — Evaluation engine

- [ ] Add `requirement_evaluation_rule` table
- [ ] Deterministic evaluators per requirement type
- [ ] Business data-source integrations
- [ ] Automatic re-evaluation on data change
- [ ] Score aggregation with weighting

## Phase 4 — Versioning and updates

- [ ] Detect when a source document has been updated externally
- [ ] Support multiple concurrent versions of a framework
- [ ] Migrate assessments when a version changes
- [ ] Re-evaluate all adopters of a version when it is superseded

## Phase 5 — AI assistant

- [ ] Ground AI answers in `compliance_check` and evaluation results
- [ ] Surface the top Kaizen roadmap items
- [ ] Guardrails against legal-advice language
- [ ] Handle credit exhaustion gracefully (already planned)

## Long-term

- [ ] Sector-specific B-BBEE charters
- [ ] Multi-entity group assessment
- [ ] Consultant mode for managing client compliance
- [ ] Public API for third-party integration
- [ ] Certification workflow with external reviewers
- [ ] Legal review audit trail (who verified which requirement, when)

## Known limitations (documented honestly)

- Framework requirements are interpreted summaries, not source text
- No automated legal-change detection
- Manual assessments reflect the user's judgement
- Compliance scores are internal indicators, not certifications
- Data-based evaluation is not yet implemented
- Reuse rights for King IV and COBIT must be confirmed before
  publishing detailed display text