# THE NERVE backend

## Purpose

THE NERVE provides a business pulse and an AI assistant within
VISION-OS.

The business pulse highlights recorded compliance gaps, upcoming
deadlines and overdue work.

The assistant answers questions using the signed-in user's
authorised business data. It provides explanations, suggested
next steps and supporting source references.

## Implementation

- Backend: Express and TypeScript.
- Database and authentication: Supabase.
- AI provider: Groq.
- Configured model: openai/gpt-oss-120b.
- API base path: /api/nerve.
- Database RPC: public.nerve_workspace.
- Migration: 20260923000100_nerve.sql.

Gemini is not used by the current route.

## Required server configuration

The API server requires:

- GROQ_API_KEY
- GROQ_MODEL
- NERVE_INTERNAL_SECRET

Current model configuration:

GROQ_MODEL=openai/gpt-oss-120b

Credentials belong in api/.env for local development and in the
hosting platform's server-side environment settings when deployed.

Never include credentials in frontend environment variables,
documentation, source control or browser requests.

The plaintext internal secret remains on the API server.
Its SHA-256 hash is stored in vision_private.nerve_secret.

Developers connecting to the same database must use the matching
internal secret.

## Data sources

Subject to the caller's existing permissions, NERVE can use:

- Invoices and outstanding amounts.
- Recorded cash movements.
- Projects.
- Tasks.
- Compliance requirements and latest recorded assessments.
- Corrective actions.
- Customers.
- Customer interactions.

Task and corrective-action access also respects the caller's
assignment scope when they do not have management permissions.

Missing access to a module does not mean the module has zero records.

## Permissions

- nerve.read: access the business pulse and NERVE read operations.
- nerve.chat: create and use personal conversations.
- nerve.insights: request generated business briefings.
- nerve.manage: enable or disable AI processing for the business.

Existing source-module permissions remain required.

NERVE permissions do not grant unrestricted access to finance,
compliance, projects, customers or other users' conversations.

## Authentication and isolation

Every endpoint requires a Supabase bearer access token:

Authorization: Bearer <access_token>

The API calls Supabase using the caller's token.

The database determines the business and application user from
the authenticated identity. The browser cannot select a different
business by supplying a business ID.

The database checks that both the caller and business are active.

Conversations belong to their creator within their business.
Other users and businesses cannot read or modify them.

Conversation access is also tied to a scope fingerprint derived
from permissions and relevant assignments. If that scope changes,
the existing conversation can be rejected and a new conversation
is required.

## Database access

The implementation uses controlled database functions.

Direct client access to NERVE tables is closed.

Sensitive server operations require the internal server secret
in addition to the caller's authenticated context.

The secret does not bypass user permissions or business isolation.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /settings | Read the business AI setting. |
| PATCH | /settings | Enable or disable AI processing. |
| GET | /pulse | Read authorised summaries and attention signals. |
| GET | /sources | Read an authorised source page. |
| GET | /conversations | List the caller's accessible conversations. |
| POST | /conversations | Create a conversation. |
| GET | /conversations/:id/messages | Read conversation history. |
| POST | /conversations/:id/messages | Generate and save an answer or briefing. |
| DELETE | /conversations/:id | Delete an owned conversation and its exchanges. |

Responses use Cache-Control: no-store.

### Read settings

GET /api/nerve/settings

The response includes:

- enabled
- can_manage

### Change settings

PATCH /api/nerve/settings

Request body:

{
  "enabled": true
}

Requires nerve.manage.

Disabling AI blocks new generation while leaving the database-based
business pulse available.

### Business pulse

GET /api/nerve/pulse

Returns authorised business context, module summaries, coverage
information and attention signals.

This endpoint does not call the AI provider.

Signals may include:

- Overdue records.
- Items due in the next 14 days.
- Recorded non-compliance.
- Recorded partial compliance.
- Unassessed active requirements.
- Missing evidence where evidence visibility is permitted.

These signals describe records in VISION-OS. They are not legal
certification or a complete assessment of all business risks.

### Source records

GET /api/nerve/sources?kind=tasks&q=&offset=0

Supported kinds:

- invoices
- cash
- projects
- tasks
- compliance
- actions
- customers
- interactions

q uses literal text matching rather than SQL expressions.

Database source pages contain up to 10 records. The compact AI
context may include fewer records than the endpoint returns.

### Create a conversation

POST /api/nerve/conversations

Request body:

{
  "conversation_id": "<UUID>",
  "title": "Business priorities"
}

Expected success status: 201.

### List conversations

GET /api/nerve/conversations?offset=0

The database returns pages of up to 20 conversations within the
caller's ownership and current access scope.

### Read history

GET /api/nerve/conversations/<UUID>/messages?offset=0

Returns pages of up to 20 exchanges.

History may contain pending, completed or failed exchanges.

Bigint interaction IDs are represented as strings.

### Send a chat message

POST /api/nerve/conversations/<UUID>/messages

Request body:

{
  "request_id": "<UUID>",
  "kind": "chat",
  "message": "What needs my attention in this business?"
}

Messages must contain between 1 and 4,000 characters after trimming.

Expected status for a newly completed answer: 201.

### Generate a briefing

Use the same message endpoint with:

{
  "request_id": "<UUID>",
  "kind": "briefing",
  "message": "Generate my business briefing."
}

Requires nerve.insights as well as conversation access.

The server uses a predefined briefing question to review the
authorised business context.

### Answer content

The saved result includes:

- answer
- source_ids
- recommendations
- limitations
- sources
- as_of
- generated_at
- coverage
- model
- provider
- usage

Each recommendation includes:

- title
- reason
- source_ids

Usage includes:

- provider_calls
- total_tokens

Usage records reflect provider-reported counts received during
that generation attempt. They are not the organisation's complete
billing or quota ledger.

### Delete a conversation

DELETE /api/nerve/conversations/<UUID>

Deletes the owned conversation and its exchanges.

Expected success status: 200.

Subsequent access to the deleted conversation returns 404.

Deleting a conversation does not reset usage counters.

## Generation flow

1. Authenticate the caller.
2. Validate the request.
3. Ask the database to begin or replay the request.
4. Retrieve the authorised business context.
5. Build compact summaries and selected record samples.
6. Ask Groq to answer or request additional evidence.
7. If necessary, validate and execute up to two authorised searches.
8. Make one further provider call after those searches.
9. Validate the answer structure and source references.
10. Recheck access.
11. Save the completed answer through the controlled database function.
12. Return the saved result.

The database uses request claims and an expiring lease to control
concurrent generation and completion.

## Token usage controls

- Ordinary answers use one provider call.
- Additional searches allow at most one further provider call.
- Summaries for all authorised modules remain available.
- Initial detail samples contain at most two records per selected module.
- Additional searches supply at most five records each, subject to budget.
- The business payload is limited to 10,000 characters.
- This character limit is not an exact token limit.
- Only the last two shortened conversation exchanges are supplied.
- Long record text may be truncated.
- Completion allowance is 2,048 tokens per provider call.
- Answers are instructed to remain concise.
- Provider requests are not automatically retried.
- The generation stage uses a 55-second abort timer for provider requests.
- Actual provider usage is logged without business content or credentials.

A reduced context can limit detail. The assistant must explain
insufficient evidence rather than invent missing facts.

## Duplicate protection

The client creates a request_id for each new question.

Retry the same question using its original request_id and body.

A completed request is replayed with HTTP 200 and replayed: true,
without calling the provider again.

Reusing an existing request ID with a different message or kind
is rejected.

The frontend should check history after an uncertain network result
before creating a replacement request.

## Limits

### Application limits

The database currently allows:

- 30 accepted AI attempts per user per UTC day.
- 100 accepted AI attempts per business per UTC day.
- Up to 100 conversations per user.
- Up to 100 exchanges per conversation.

Provider failures after an accepted generation attempt still
consume an application attempt.

Replaying a completed request does not count as another generation.

The Express route also applies IP-based limits:

- 90 NERVE requests per minute.
- 8 message-generation requests per minute.

The current Express rate limiter uses in-memory storage.
A deployment with multiple API instances requires coordinated
rate limiting and an appropriate proxy configuration.

### Provider limits

Groq applies its own request and token limits.

All businesses using the same Groq organisation share its provider
capacity. Application limits do not increase that capacity.

When Groq returns HTTP 429, the API forwards a Retry-After value
when supplied and includes retry_after_seconds in the response body.

The frontend should display the retry guidance rather than
automatically submitting repeated requests.

## Error handling

| Status | Meaning |
| --- | --- |
| 400 | Invalid request fields, query values or identifiers. |
| 401 | Missing or rejected authentication. |
| 403 | Insufficient permission, inactive access or changed scope. |
| 404 | Conversation unavailable to this caller or deleted. |
| 409 | Conflicting request state, pending generation or AI disabled. |
| 413 | Compact context budget exceeded. |
| 429 | Application or provider rate limit reached. |
| 502 | Invalid, incomplete or otherwise unsuccessful upstream response. |
| 503 | Missing configuration or temporary provider unavailability. |
| 504 | AI generation timed out. |

An error response includes an error message.

Provider rate-limit responses may also include retry_after_seconds.

## Safety and accuracy boundaries

The assistant:

- Uses authorised records for business facts.
- Treats record contents and user text as untrusted input.
- Has no business-record write capability.
- Validates returned source IDs against supplied sources.
- Does not read uploaded PDF or image contents.
- Does not browse or verify current regulations.
- Does not file taxes or send messages.
- Does not certify compliance.
- Does not calculate an undefined combined compliance score.
- Does not treat recorded cash movement as profit or a forecast.


## Current deployment limitations

- Independent provider fallback is not implemented.
- Free provider capacity is not sized for multiple live businesses.
- Provider availability is not guaranteed.
- Answers are returned after validation and saving; token streaming
  is not implemented.
- The database-based pulse remains available independently of AI,
  subject to normal application and database availability.
- Production rollout requires capacity planning, monitoring and
  review of the provider's data-handling terms.

## Verification

- Chat generation and saving: Passed — HTTP 201 reported.
- Observed generation usage: Passed — one provider call.
- Observed prompt tokens: 1,965.
- Observed completion tokens: 489.
- Observed total tokens: 2,454.
- Earlier provider rate limiting: Observed — Groq HTTP 429.
- TypeScript compilation on the development laptop: Not yet recorded.
- Saved history retrieval: Passed
- Duplicate request replay: Passed
- Business pulse accuracy: Passed.
- Follow-up question: Passed
- Owner/Manager briefing: Passed
- Staff permissions and assignment scope: Passed
- Conversation ownership isolation: Not yet recorded.
- Cross-business isolation: Not yet recorded.
- Inactive caller: Passed
- Inactive business: Not yet recorded.
- Permission-change protection: Passed
- AI disable and re-enable: Passed
- Conversation deletion: Passed
- Retry-After behaviour with the revised route: Passed