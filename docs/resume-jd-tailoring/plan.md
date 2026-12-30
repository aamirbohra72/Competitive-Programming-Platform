# Implementation Plan: JD-Based Resume Tailoring

Date: 2026-11-16  
Status: Implemented and validated with synthetic resumes and mocked AI responses.

## Summary

Add a **Tailor to Job Description** section inside the existing Resume Builder. A user pastes a JD, generates suggested edits, reviews before/after differences, selects edits, and downloads the resulting resume using the existing templates and PDF exporter.

Confirmed scope:

- JD input is pasted text only.
- Users preview changes and apply selected edits.
- Keep the original and the latest tailored draft in the current browser.

This is a feature addition, not a rewrite. The requirements below capture the request and confirmed choices; technical limits and safeguards are implementation recommendations.

## Existing Project Integration

| Existing capability | Source | Plan |
|---|---|---|
| Resume form, templates, preview, autosave | `apps/web/src/components/resume/ResumeBuilder.tsx` | Extend this flow; do not introduce another resume builder. |
| Resume interfaces | `apps/web/src/types/resume.ts` | Add tailoring-specific types alongside existing types. |
| User-scoped browser keys | `apps/web/src/lib/userScopedStorage.ts` | Reuse for the tailoring draft; reset state on account changes. |
| API client and auth | `apps/web/src/lib/api.ts` | Reuse authenticated JSON requests and error presentation. |
| Resume routes and controller | `apps/api/src/routes/careers.ts`, `apps/api/src/controllers/careersController.ts` | Add a separate tailoring endpoint. |
| Resume AI and Zod validation | `apps/api/src/services/resumeLlmService.ts` | Add tailoring without changing existing import/suggest behavior. |
| AI transport and timeout | `apps/api/src/services/groqAiService.ts` | Reuse server-side Groq integration; do not add another provider. |
| PDF export | `apps/web/src/components/resume/downloadResumePdf.ts` | Export the accepted draft through the existing renderer. |

Important existing behavior: generic AI suggestions immediately replace the current resume and can fall back to heuristic advice. The new tailoring operation must instead return reviewable edits and explicit failures. Do not copy the immediate-replacement or heuristic-success behavior.

## Requirements

| ID | Requirement |
|---|---|
| REQ-001 | Provide pasted-JD input inside the Resume Builder, using the current structured resume as the source. |
| REQ-002 | Generate evidence-grounded, JD-relevant suggestions and explain missing qualifications without inventing them. |
| REQ-003 | Show before/after edits and reasons; apply only selected edits, with no automatic overwrite. |
| REQ-004 | Preserve the original and latest tailored draft across reloads in user-scoped browser storage. |
| REQ-005 | Retain manual editing, templates, PDF import, generic suggestions, preview, and PDF download. |
| REQ-006 | Validate inputs/outputs, require authentication for AI tailoring, and show actionable errors without destroying drafts. |
| REQ-007 | Protect against stale results, account changes, unsafe AI output, and accidental disclosure of personal contact information. |

## User Journey

1. Build or import a resume as today.
2. Expand **Tailor to Job Description** below the existing toolbar.
3. Paste the JD. Show character count, source-resume status, and a short AI/privacy notice.
4. Click **Generate tailored suggestions**. Disable duplicate generation and show a loading state.
5. Review:
   - Supported JD requirements, each linked to source resume evidence.
   - Missing or unsupported requirements, clearly marked as gaps.
   - Changes grouped by summary, skills/tools order, experience bullets, and project bullets.
   - Each change's original text, proposed text, and rationale; edits start unselected.
6. Select useful changes and click **Apply selected changes**.
7. View **Original** or **Tailored**; manually refine the tailored draft and download it.
8. **Discard tailored draft** returns to the preserved original after confirmation. A new JD replaces only the latest tailoring session after confirmation, not the original.

Use descriptive requirement coverage, not an unexplained numerical "ATS score" or a promise of interview success.

## Technical Context

- Stack: existing Next.js/React/TypeScript frontend and Express/Zod API.
- Storage: localStorage only; no Prisma changes, migration, cloud version history, or new package.
- AI: reuse the existing server-side Groq client and configuration. Missing configuration is an explicit unavailable state.
- Proposed limits: trimmed JD length 100-20,000 characters; structured resume payload up to 100 KB serialized UTF-8; at most 40 changes. Enforce server-side and mirror relevant limits in the UI.
- Require meaningful source content: at least a nonempty summary or an experience/project bullet; contact details alone are insufficient.
- One explicit generation request at a time in the UI. No automatic regeneration, background polling, or new queue.
- Do not raise the API's existing 2 MB JSON body limit.

### Planning Inputs and Constraints

- Existing architecture reference: `../../ARCHITECTURE.md`; implementation files above are the more current source for Resume behavior.
- No standalone feature spec, constitution, project topology, or upstream design artifacts were supplied. This document records the confirmed feature scope inline and is not a migration-pipeline gate approval.
- No matching migration guidelines apply; available transformation guidelines target Java migrations, not this TypeScript feature.
- Preserve existing data and behavior; isolate the new endpoint and browser state.
- Semantic truthfulness cannot be guaranteed by schema validation or prompts. Deterministic field restrictions plus explicit human review are required; do not claim automated factual verification.

## Implementation Steps and Task Breakdown

### Phase 1: Foundational contracts and safe state

#### P1.1 - Define bounded, reviewable edits

Requirements: REQ-002, REQ-003, REQ-006, REQ-007.

Use a discriminated union of allowed changes, not arbitrary JSON paths or an AI-produced replacement resume. Allow summary rewrites, individual experience/project bullet rewrites, and reordering of existing skills/tools. Keep headline, names, employers, job titles, dates, links, education, achievements, entry IDs, and all other fields unchanged in v1.

Each edit includes a server-assigned ID, typed target, source value, proposed value, reason, and source evidence references. Experience/project targets use entry ID and bullet index. Reordering must preserve the exact existing items and counts. Reject duplicate/conflicting targets, nonexistent targets, mismatched source values, and unknown fields. Do not support adding/removing entries or adding new skills/metrics.

- [x] T001 [Plan:P1.1] Add request, response, evidence-reference, and discriminated-change interfaces in `apps/web/src/types/resume.ts`; add matching strict Zod schemas and bounded input validation in `apps/api/src/services/resumeTailoringService.ts`. Check interface/schema parity explicitly.

#### P1.2 - Define original/draft lifecycle and selective application

Requirements: REQ-003, REQ-004, REQ-005, REQ-007.

Keep the existing `career-resume-builder-v1` record readable and unchanged as the base/original record. Add a versioned `career-resume-tailoring-v1` key through `userScopedStorageKey`, holding the original snapshot, source revision, JD, validated suggestions, selected IDs, tailored draft, and active view. Keep only one latest session.

Capture the original when generation first succeeds; failed generation must not replace a prior session. Reviewing/selecting suggestions does not change resume data. Build the first tailored draft from the original plus selected changes, then allow manual edits. Applying a changed selection after manual edits requires confirmation before rebuilding the draft.

- [x] T002 [Plan:P1.2] Add `apps/web/src/components/resume/resumeTailoringState.ts` for versioned persistence, schema-checked loading, source comparisons, and immutable selective application. Reject stale or unknown changes and report corrupt/quota/unavailable-storage errors; do not silently claim a save succeeded.

### Phase 2: Generate evidence-grounded suggestions

#### P2.1 - Add the tailoring operation

Requirements: REQ-001, REQ-002, REQ-006, REQ-007.

Add authenticated `POST /api/careers/resume/tailor` with `{ resume, jobDescription }`. Return `{ changes, matchedRequirements, missingRequirements, warnings }`, not a replacement resume or generic resume score. Require evidence references to valid source fields for supported matches and edits.

Treat both JD and resume as untrusted data, never instructions. Prompt only with professional source fields necessary for tailoring; omit name, email, phone, street/location details, and personal URLs from the provider payload. Explain that professional content and the JD are sent to the configured AI provider before generation, and require explicit user confirmation. Do not log request content, resume text, JD text, or raw provider output.

Provider instructions must prohibit new qualifications, metrics, seniority, employers, dates, and achievements. Preserve every source entry. Server validation checks structural invariants, target allowlists, evidence references, and exact skill/tool permutations; unsupported qualifications are gaps, never edits. The UI still requires human factual review.

- [x] T003 [Plan:P2.1] Add `tailorResumeToJobDescription` in `apps/api/src/services/resumeTailoringService.ts`, reusing Groq transport and applying redaction, bounded prompts, strict output parsing, target/evidence validation, and server-generated edit IDs. Do not use the generic suggestion fallback.
- [x] T004 [Plan:P2.1] Add `tailorResume` to `apps/api/src/controllers/careersController.ts` and the authenticated route in `apps/api/src/routes/careers.ts`. Use existing `AppError` and `.catch(next)` conventions.

Error behavior:

- 400: invalid JD, invalid/oversized resume, or insufficient source content.
- 401: sign-in required, using existing auth handling.
- 502: malformed or disallowed model output.
- 503: missing AI configuration, provider unavailable, timeout, or provider rate limit; include an actionable message.
- Leave original, prior tailored draft, and JD input intact on all failures.

Do not automatically retry malformed or unsafe output. If Groq rejects JSON generation in JSON mode,
retry once without that mode and apply the same strict output validation. Other provider failures are
not retried by the tailoring service.

### Phase 3: Paste, review, apply, and export

#### P3.1 - Add the tailoring panel

Requirements: REQ-001, REQ-002, REQ-003, REQ-006, REQ-007.

- [x] T005 [Plan:P3.1] Create `apps/web/src/components/resume/ResumeTailoringPanel.tsx` with JD input/count, sign-in state, provider notice/confirmation, generate/loading/error states, evidence/gap lists, grouped selectable before/after cards, and apply/discard controls. Handle a valid zero-change response as "No supported changes found", not an error.
- [x] T006 [Plan:P3.1] Extend `apps/web/src/components/resume/resume.module.css` for the panel and diff cards, reusing current visual conventions. Ensure keyboard controls, labeled checkboxes, announced loading/errors, narrow-screen stacking, and print exclusion.

#### P3.2 - Integrate browser persistence and existing editing/export

Requirements: REQ-003, REQ-004, REQ-005, REQ-007.

- [x] T007 [Plan:P3.2] Integrate the panel and state helper in `apps/web/src/components/resume/ResumeBuilder.tsx`. Keep base autosave separate from tailored autosave; wire Original/Tailored views so form, preview, and existing PDF exporter all use the active resume, while template choice remains shared.
- [x] T008 [Plan:P3.2] In `apps/web/src/components/resume/ResumeBuilder.tsx`, invalidate outstanding results when the JD, source resume, import, generic suggestions, or account changes; clear pending selections on invalidation. Capture account key and source/JD revisions per request and discard late responses that no longer match. Confirm before replacing a pending review or draft. Never persist one account's state under another account's key.

Original edits, PDF import, and generic suggestions continue to work on the Original view; editing those inputs invalidates a prior tailoring session after confirmation. On the Tailored view, retain manual editing and PDF export; disable import and generic suggestions with an explanation and a switch-to-original action. Never silently overwrite either resume. Switching views itself does not mutate data.

### Phase 4: Delivery checks and documentation

#### P4.1 - Verify acceptance criteria and document the feature

Requirements: REQ-001 through REQ-007.

- [x] T009 [Plan:P4.1] Update `README.md` with the tailoring workflow, sign-in and existing AI configuration requirements, factual-review warning, local-only storage/privacy limitations, and v1 exclusions.
- [x] T010 [Plan:P4.1] Build the API with `npm run build -w @codeforces/api` and web with `npm run build -w @codeforces/web`; exercise the acceptance scenarios below against the integrated app. Record actual outcomes and distinguish AI-provider checks from deterministic UI/API checks.

Task dependencies: T002 and T003 depend on T001; T004 depends on T003; T005 depends on T001; T006 depends on T005; T007 depends on T002, T004, T005, T006; T008 depends on T007; T009 and T010 depend on T008. No automated test tooling or test-generation tasks are introduced by this planning request.

## Acceptance Checklist

- [ ] Blank/99-character JD is rejected; 100- and 20,000-character JDs pass length validation; 20,001 is rejected without a provider call.
- [ ] Contact-only resumes, invalid shapes, oversized resume payloads, and unauthenticated requests are rejected before AI use.
- [ ] Generating/reviewing suggestions does not change the original. Applying one edit changes only its allowed target; unchecked edits remain unapplied.
- [ ] Employer/date/contact/education changes, invented skill items, duplicate targets, stale source values, and nonexistent evidence/targets are rejected.
- [ ] Missing qualifications appear as gaps rather than inserted skills or claims. A reviewer checks representative rewrites for factual fidelity.
- [ ] Manual draft edits survive reload. Original and draft both survive reload independently; switching views never copies one over the other.
- [ ] Changed JD/source/import, switching accounts, signing out, and out-of-order responses cannot apply or save stale suggestions to the wrong resume/account.
- [ ] Missing key, invalid model JSON, provider timeout/rate limit, and storage failure show clear messages and retain recoverable in-memory content. No heuristic response is labeled successful tailoring.
- [ ] Inspect outgoing provider payload construction and logs: contact fields are omitted, raw resume/JD content is not logged, and generation requires provider-disclosure confirmation.
- [ ] PDF export uses the active view and current template; original and tailored exports remain distinct, and the tailoring panel never prints.
- [ ] Existing base records load without migration; PDF import, generic suggestions on Original, all three templates, and normal base autosave still work.

## Requirement Mapping

| REQ ID | Description | Plan Items | Planned Implementation Evidence |
|---|---|---|---|
| REQ-001 | Paste JD and use current resume | P2.1, P3.1, P4.1 | ResumeTailoringPanel, careers tailoring route, README |
| REQ-002 | Truthful suggestions and qualification gaps | P1.1, P2.1, P3.1, P4.1 | Strict edit schemas, tailorResumeToJobDescription, evidence/gap UI |
| REQ-003 | Preview and selectively apply edits | P1.1, P1.2, P3.1, P3.2, P4.1 | Typed changes, immutable application helper, review cards |
| REQ-004 | Preserve original/latest local draft | P1.2, P3.2, P4.1 | Versioned user-scoped tailoring storage and ResumeBuilder integration |
| REQ-005 | Preserve editing/templates/import/export | P1.2, P3.2, P4.1 | Active-view integration and existing exporter, acceptance checks |
| REQ-006 | Auth, validation, explicit failures | P1.1, P2.1, P3.1, P4.1 | Zod validation, authenticate, AppError mappings, error states |
| REQ-007 | Stale-result/account/privacy safeguards | P1.1, P1.2, P2.1, P3.1, P3.2, P4.1 | Allowlisted edits, redacted provider payload, confirmation, revision guards |

## Out of Scope / Later Options

- JD files, job-URL fetching, OCR, DOCX import/export, and automatic job applications.
- Account/database resume history, multiple saved job versions, and cross-device sync.
- Automatic insertion of skills, fabricated impact metrics, or guaranteed ATS outcomes.
- General redesign of the Resume Builder or changes to existing generic suggestion behavior.
- Production-wide AI quotas/rate limiting; authenticated access and a disabled loading button are not a complete abuse-control system. Address centrally if exposing paid AI capacity broadly.

## Implementation and Validation Results

- Implemented all 10 tasks. Kept backend tailoring in a focused `resumeTailoringService.ts` rather than expanding the existing import/suggest service; existing import/suggest behavior is unchanged.
- Added optional cancellation to the existing API client's POST options so changes of JD/source/account abort obsolete browser requests as well as reject late results.
- API and web production builds passed. The web build reports existing hook-dependency and outdated Browserslist warnings outside this feature.
- `apps/api/scripts/test-resume-tailoring.ts` passed with a mocked Groq transport, including an ephemeral authenticated Express-route probe, strict input/output validation, redaction, and explicit error behavior.
- `apps/api/scripts/test-resume-tailoring-state.ts` passed: selective/immutable application, target/evidence/permutation restrictions, persisted manual drafts, stale source/JD rejection, and corrupt state.
- Browser checks against the production build passed: unchecked initial edits, selected-only application, original/draft separation, manual-draft reload, provider-error preservation, 99-character rejection, zero changes, stale JD/account responses, aborted requests, quota-error notification, explicit reset, and corrupt-original non-overwrite.
- Browser checks also covered all three templates, mocked existing PDF-import and generic-suggestion UI flows, a 390px mobile layout, and hiding tailoring controls in print.
- Original and tailored PDF blobs were generated with the existing exporter: `application/pdf`, 70,671 and 71,008 bytes for the synthetic fixtures, with distinct `Example-Candidate-resume.pdf` and `Example-Candidate-tailored-resume.pdf` names. Verified the PDF blob and browser save dispatch; the integrated browser did not expose a download-completion event.
- No live AI requests or database writes were made. Live-provider output quality and semantic factual accuracy remain a human review responsibility; the checkbox checklist above remains the release checklist, not a claim that live AI was exercised.
- No dependencies or database migrations were added.

### Follow-up: invalid provider results (2026-11-17)

- Reproduced two reliability problems: the request did not enable JSON output mode, and a harmless unchanged skills suggestion rejected an otherwise valid set of edits.
- Enabled JSON mode and documented every exact change/evidence shape, zero-based indices, field limits, and unchanged-edit handling in the provider prompt.
- Unchanged edits are removed only after validating their source, target, evidence, and skill/tool membership. A warning explains the omission. Unsafe or malformed changes still fail closed.
- Added static validation diagnostics without logging provider text, resume values, or JD content.
- Clarified the independent resume-review notice to list the actual sections needing attention.
- Regression script, API build, frontend type-check, and state checks passed. Follow-up live-provider checks used only synthetic data; the running authenticated API returned HTTP 200 with one change, three supported requirements, and two gaps. No user's resume/JD was sent by these checks.

### Follow-up: provider unavailable (2026-11-17)

- The reported unavailable error did not reproduce with synthetic input; the running API returned HTTP 200. Its exact cause remains unconfirmed.
- Groq's JSON-generation failure now triggers one bounded retry without JSON mode; the response must still pass all existing safety checks. Other failures remain explicit and are not retried.
- Groq HTTP status and known error code distinguish invalid credentials, oversized model context, rate limiting, timeout, and certificate errors from generic unavailability. Diagnostics do not log provider content.
- Mocked recovery, retry-bound, authentication, oversized-input, network, and invalid-fallback cases passed; the API build and live synthetic request passed.

Coverage: 7 requirements mapped, 6 plan items, 10 implementation tasks completed.
