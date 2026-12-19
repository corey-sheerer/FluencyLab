# FluencyLab GitHub Issue Template

Match the depth, clarity, and structure of FluencyLab's existing roadmap issues (`#6`–`#12`). Omit sections that truly do not apply (e.g., omit `infra/` for a pure UI polish issue), but always include **Summary**, **User Experience**, **Dependencies & Out of Scope**, and **Acceptance Criteria**.

```markdown
## Summary
One concise paragraph stating what this feature/fix delivers and how it fits into FluencyLab.

## Motivation & Goals
- Concrete learner problem or roadmap need being solved.
- Bullet list of clear outcomes (aligned with `docs/project-overview.md` and `docs/design-principles.md`).

## User Experience & End-to-End Flow
Describe the exact learner journey (`apps/web/src/domains/<domain>/`):
1. **Entry point:** Where the user starts (signed-out vs. signed-in behavior if relevant).
2. **Core interaction:** Step-by-step flow, visual feedback, and completion/return path.
3. **Ergonomics & edge states:** Mobile-first (`375px` baseline, `44px` touch targets, `dvh` viewport safety), Warm Editorial Paper semantic tokens, empty/loading states, and graceful error/partial-failure behavior.

## Architecture & Cross-Service Contract
- **OpenAPI First (`services/api/openapi.json` + `make web-api-types`):**
  - List new/modified endpoints with explicit `operationId`s and RFC 7807 `ProblemDetail` error codes.
- **Backend (`services/api`):**
  - Target domain slice (`internal/domains/<domain>/`), Firestore collection paths, and auth/tenant-isolation rules.
- **Frontend (`apps/web`):**
  - Target domain slice (`src/domains/<domain>/`), TanStack Query hooks via `src/lib/http/request.ts`, and Zustand store boundaries.
- **Vertex AI (`agents/`) / Infrastructure (`infra/`):** *(if applicable)*
  - Typed Pydantic tools, prompt paths, least-privilege IAM, zero hardcoded cloud IDs, cost/quota guardrails.

## Dependencies & Out of Scope
- **Depends on:**
  - `#<N>` (<Short title> — why this issue depends on it)
  *(Or "None — ready to implement immediately.")*
- **Out of scope (follow-up issues):**
  - Explicit non-goals so implementation stays focused and committable.

## Acceptance Criteria
- [ ] User-facing behavior & mobile-first UX checks.
- [ ] API / OpenAPI contract & `make web-api-types` sync (if applicable).
- [ ] Security, tenant isolation, and error-handling checks.
- [ ] High-signal tests covering happy path, validation errors, and failure cases.
- [ ] All verification commands pass across every touched stack (`apps/web`, `services/api`, `agents/`, `infra/`).
```
