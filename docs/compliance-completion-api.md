# Compliance completion API

Base path: /api/compliance-workspace

Authentication: Supabase bearer token.
Business/user identity is derived in the database.
No service role key is used.

## Endpoints

| Method | Path | Result |
|---|---|---|
| GET | /frameworks | Framework search and pagination |
| PATCH | /frameworks/:id | Edit or activate/deactivate framework |
| GET | /requirements | Requirements for framework_id |
| PATCH | /requirements/:id | Edit requirement |
| GET | /actions | Filtered corrective actions |
| PATCH | /actions/:id | Edit details/reassign |
| GET | /overview | Active-framework compliance summary |
| POST | /documents/prepare | Reserve an upload |
| PUT | /documents/:id/content | Upload file bytes |
| POST | /documents/:id/complete | Finalize evidence |
| POST | /documents/:id/cancel | Cancel pending evidence |
| GET | /documents | Evidence/version listing |
| GET | /documents/:id/download | Authenticated attachment |
| GET | /reminder-rule | Read reminder configuration |
| PUT | /reminder-rule | Save reminder configuration |
| GET | /notifications | Own accessible notifications |
| PATCH | /notifications/:id | Mark read/unread |
| GET | /audit | Six-entity audit listing |

## Pagination and filters

All paginated lists:
limit defaults to 25, range 1..100.
offset defaults to 0, range 0..1000000.

Frameworks:
q, active=all|true|false.

Requirements:
framework_id required.
q, priority=low|medium|high|critical.
due=all|overdue|upcoming|undated.

Actions:
q, status=open|in_progress|completed.
assigned_user_id optional.
due=all|overdue|upcoming.

Documents:
requirement_id required.
root_document_id optional.
state=ready|pending|cancelled|all.
Non-ready records are visible only to their uploader.

Notifications:
unread=true|false.
Only the caller's currently accessible records.

Audit:
entity_name, entity_id, action.
entity_id requires entity_name.
audit_log_id is a string.

## Mutations

Framework, requirement and action detail edits require
expected_revision.

Reminder first creation uses expected_revision=0.
Later saves use the returned revision.

Document preparation uses a client-generated request_id UUID.
Retries reuse that UUID and the same payload.

Upload content uses application/octet-stream.
Maximum 10 MiB. Supported declared types: PDF, PNG, JPEG.

Completion/cancellation POST bodies are empty JSON objects.

## Behaviour

Existing creation, assessment and status endpoints remain.

Ready evidence is immutable; upload a new version.
Pending reservations expire after one hour.
Cancelled versions can leave gaps in version numbers.
cleanup_pending=true means retry cancellation cleanup.

Storage and database writes are separate transactions.
Inspect upload state before retrying an uncertain write.
Abandoned objects require Storage API/dashboard cleanup.
Do not delete storage.objects metadata manually.

The basic Express signature check is not malware scanning.
Direct authorized Storage uploads are governed by Storage
policies and declared metadata.

Overview uses latest assessments in active frameworks.
Unassessed requirements are counted separately.
Internal average excludes unassessed requirements.
No assessments means a null average.

Frequency is descriptive; next_due_date is maintained explicitly.
Completing actions does not automatically reassess compliance
or advance requirement deadlines.

Reminders are in-app and run hourly.
sent_at means available in the inbox, not emailed.
One notification per user/record/deadline/stage.
Historical notifications preserve their original due date.

Existing audit triggers remain.
New audit entities: document and automation_rule.
No hard-delete API is added.

## Verification

- Backend build/typecheck: PASS
- Backend lint, if configured: PASS
- Migration/security checks: PASS
- Owner/Manager: PASS
- Staff/direct RPC: PASS
- Business and Storage isolation: PASS
- Inactive records: PASS
- Revision conflicts: PASS
- Evidence lifecycle and versions: PASS
- Cancellation/recovery: Tested
- Reminder deduplication: PASS
- First successful scheduled run: PASS
- Notifications after reassignment: PASS
- Audit: Tested
- Pagination/validation: PASS
- Existing-flow regression: Tested