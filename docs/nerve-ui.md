# THE NERVE frontend

## Purpose

Provides the business pulse, source exploration and private AI
conversations for the NERVE backend.

## Files

- web/src/lib/nerveApi.ts
- web/src/features/nerve/useNerveQuery.ts
- web/src/features/nerve/NervePage.tsx
- web/src/features/nerve/nerve.css
- web/src/features/business/Workspace.tsx

## Features

- Business summaries and attention signals.
- Authorised source search and pagination.
- Private conversation creation and listing.
- Chat questions and generated briefings.
- Saved conversation history and pagination.
- Supporting source records and coverage information.
- Owner-controlled AI enablement.
- Confirmed conversation deletion.
- Rate-limit messages and retry countdowns.

## AI usage

Opening the module, viewing the pulse, browsing sources and reading
history do not generate AI answers.

Generation occurs only after an explicit Send question,
Generate briefing or retry action.

The browser does not contain an AI provider key.

## Recovery

Failed message requests retain their original request ID while
the conversation remains mounted.

Saved failed or expired pending requests can be retried from history.

The frontend reads history after an unsuccessful send and does not
automatically retry generation.

Leaving the page does not guarantee cancellation on the server.
Users should refresh history before repeating an uncertain request.

A completed request can replay its saved answer without new generation.

## Access

- nerve.read controls module visibility.
- nerve.chat controls conversation access.
- nerve.insights controls the briefing action.
- nerve.manage and the server setting response control configuration.

The backend remains authoritative for permissions, active status,
ownership and business isolation.

## Limitations

- Answers are displayed after generation and saving; no token streaming.
- Provider capacity remains shared across the application.
- Independent AI provider fallback is not implemented.
- Full conversation history is stored, but the backend supplies only
  shortened recent context to the model.
- Displayed citations do not independently prove an interpretation.
- Navigating away during generation requires checking history on return.

## Verification

Record actual results.

- Lint: Passed
- Production build: Passed
- Business pulse: Passed
- Source search: Passed
- Source pagination: Not Tested
- Conversation creation: Passed
- Conversation pagination: Not Tested
- Chat generation: Passed
- Saved history: Passed
- History pagination: Not Tested
- Follow-up question: Passed
- Briefing: Passed
- Supporting sources: Passed
- AI enable and disable: Passed
- Staff permissions: Passed
- User ownership isolation: Passed
- Business isolation: Passed
- Inactive access: Passed
- Rate-limit countdown: Not Tested
- Duplicate-safe retry: Passed
- Backend outage and recovery: Passed
- Conversation deletion: Passed