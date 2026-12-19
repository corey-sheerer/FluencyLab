# Antigravity Workflow Guide: Feature Planning & Feature Delivery

This guide explains how to use FluencyLab's Antigravity setup (`.agents/`) to go from a rough feature idea to a well-designed GitHub issue on **FluencyLab Features and Bugs** (Project `#1`), and from a Project `#1` card to reviewed, tested commits pushed to a feature branch.

---

## 1. How the Pieces Fit Together

FluencyLab uses two paired playbooks (**Skills**) backed by specialized **Subagents** and stack-specific **Rules**:

```text
  Feature Idea
       │
       ▼
  [feature-planning]   ── feature-designer (pro) + architect (pro)
       │                  (you review & approve draft + dependencies)
       ▼
  GitHub Issue on Project #1 ("FluencyLab Features and Bugs")
       │                  Status: Backlog (if blocked) or Ready (if unblocked)
       ▼
  [feature-delivery]   ── architect (pro) → YOU APPROVE PLAN
       │                  └─ Per task: developer (flash) → verifier (flash) → reviewer (pro) → commit
       │                  └─ Final: full-feature verifier + reviewer (pro) → push
       ▼
  Feature Branch Pushed (Card moved to "In review")
```

### Subagent Roster & Model Tiers

| Agent | Model Tier | Permissions | Responsibility |
| :--- | :--- | :--- | :--- |
| **Orchestrator** *(your main chat)* | Your UI model | Full + Git/GitHub | Runs `gh` and `git` commands (`checkout`, `pull`, `commit`, `push`, issue/board writes) and coordinates subagents |
| **`feature-designer`** | `pro` | Read-only | Learner UX, mobile-first ergonomics (`375px`, `44px` targets), efficiency/cost guardrails, and alignment with `docs/project-overview.md` & `docs/design-principles.md` |
| **`architect`** | `pro` | Read-only | Codebase fit, technical dependency mapping, OpenAPI/schema impact, and ordered committable task plans |
| **`developer`** | `flash` | Edit + shell | Implements one scoped task at a time following `.agents/rules/*.md` and fixes review feedback (never commits or pushes) |
| **`verifier`** | `flash` | Read + shell | Runs `AGENTS.md` quality gates (`npm`, `go`, `uv/pytest`, `terraform`) + the frontend design-system/mobile-first scan |
| **`reviewer`** | `pro` | Read + `git diff` | Audits uncommitted task diffs and full `main...HEAD` diffs against `.agents/rules/*.md` and `docs/design-principles.md`; returns `APPROVE` or `CHANGES_REQUESTED` |
| **`scout`** *(optional)* | `flash_lite` | Read-only | Fast symbol, route, and `operationId` tracing across all four stacks |
| **`log-triage`** *(optional)* | `flash` | Read-only | Condenses noisy test failures, stack traces, or Terraform diffs into root causes |

### Rules Referenced Automatically
Both `developer` (while coding) and `reviewer` (while auditing diffs) enforce:
- `.agents/rules/00-monorepo-core.md` *(always on)*
- `.agents/rules/05-design-principles.md` *(design/architecture work — routes to `docs/design-principles.md`)*
- `.agents/rules/10-frontend-react.md` *(`apps/web`)*
- `.agents/rules/20-backend-fastapi.md` *(`services/api` Python, if present)*
- `.agents/rules/21-backend-go.md` *(`services/api` Go)*
- `.agents/rules/30-vertex-agent.md` *(`agents/` & `**/vertex/**`)*
- `.agents/rules/40-infra-terraform.md` *(`infra/`)*

---

## 2. Playbook 1: `feature-planning` (Idea → GitHub Issue + Project Board)

Use `feature-planning` whenever you want to think through a new feature, UX improvement, or complex bug fix and file structured, dependency-linked issue(s) on **FluencyLab Features and Bugs** (`corey-sheerer/FluencyLab`, Project `#1`).

### What Happens Step-by-Step
1. **Board Context:** Orchestrator fetches open issues and Project `#1` items via `gh` so the plan references real issue numbers and avoids duplication.
2. **UX & Product Design (`feature-designer`, `pro`):** Reads `docs/project-overview.md`, `docs/design-principles.md`, `docs/features/`, and existing UI/API slices to design the learner flow, mobile-first ergonomics, edge/error states, and cost/efficiency guardrails.
3. **Codebase Fit & Dependencies (`architect`, `pro`):** Checks cross-service impact (`apps/web`, `services/api`, `agents/`, `infra/`), recommends whether to keep 1 issue or split into ordered issues, and identifies blocking `#N` issues.
4. **Your Review & Approval *(Hard Stop)*:** Antigravity presents the draft issue(s), dependency graph, board status (`Backlog` vs. `Ready`), and any open UX trade-offs. Nothing is written to GitHub until you approve.
5. **Create, Pin & Link:** After approval, Orchestrator creates the issue(s), adds them to Project `#1`, sets `Status` (plus optional `Priority`/`Size`), and wires **both** native GitHub `blocked_by` relationships and the `## Dependencies & Out of Scope` body section.

### Example: Planning a New Feature

**Your prompt:**
> Use `feature-planning` to design a "Weak Words Quick Review" feature so learners can jump straight into a 5-card session of words they missed recently. Keep it mobile-first and low-friction, and add the resulting issue(s) to our project board with any dependencies.

*(Tip: For bigger or more open-ended ideas, add *"run `/grill-me` to walk me through the UX trade-offs first"*.)*

**What you'll see:**
1. Antigravity checks open issues (`#6` Auth, `#8` Create Hub, `#10` Shared Visual Assets, etc.) and spots that per-user missed-word history requires authenticated user progress storage (`#6`).
2. `feature-designer` drafts the learner flow:
   - Entry point on the signed-in **Home** screen ("Review 5 weak words" card with `44px` touch target, hidden or replaced with a sign-in teaser when signed out).
   - Reuses the existing Flashcards study tool (`SessionCard` / `StudySense`) rather than building a second flashcard player.
   - Defines empty states ("No weak words yet—complete a flashcard session to unlock quick review") and graceful fallback if fewer than 5 missed words exist.
3. `architect` checks `services/api/openapi.json`, `apps/web/src/domains/flashcards/`, and `docs/design-principles.md`, confirms it fits as a single enhancement issue, and flags `#6` (User Identity & Google OAuth) as a hard dependency (plus notes whether progress persistence is included or split into a prerequisite issue).
4. Antigravity pauses and shows you the draft issue title, body preview, proposed `Status: Backlog`, `Priority: P1`, `Size: M`, and dependency link (`blocked_by: #6`), asking: *"Want any UX tweaks or should I create this issue on Project `#1`?"*
5. You reply: *"Looks great—make the default session size configurable (5 or 10 cards) and create it."*
6. Antigravity updates the draft, runs `gh issue create`, adds the new issue (e.g., `#13`) to Project `#1`, sets `Status = Backlog`, `Priority = P1`, `Size = M`, attaches the native GitHub `blocked_by` link to `#6`, and hands you the live issue URL.

---

## 3. Playbook 2: `feature-delivery` (GitHub Issue → Reviewed & Pushed Branch)

Use `feature-delivery` when you're ready to implement a `Ready` issue or bug card from Project `#1` end-to-end.

### What Happens Step-by-Step
1. **Fetch Issue & Check Blockers:** Orchestrator runs `gh issue view` and checks native `blocked_by` links. If an open blocker exists, it warns you before starting.
2. **Refresh `main`:** Ensures a clean working tree, then runs `git checkout main && git pull --ff-only`.
3. **Branch & Board Update:** Cuts `feat/<num>-<slug>` (or `fix/<num>-<slug>`) and moves the Project `#1` card to **`In progress`**.
4. **Plan & Approval *(Hard Stop)*:** `architect` (`pro`) creates an ordered list of small, independently committable tasks (`Task 1 .. Task N`) with exact files, applicable `.agents/rules/*.md`, and verification commands. **Execution stops until you approve the plan.**
5. **Per-Task Loop (`Task 1 .. Task N`):**
   - `developer` (`flash`) implements `Task k` following the matching rules.
   - `verifier` (`flash`) runs the `AGENTS.md` quality gates for every touched stack. If any gate fails, it bounces directly back to `developer` before spending `pro` review tokens.
   - `reviewer` (`pro`) audits `git diff` against the task criteria, `.agents/rules/*.md`, and `docs/design-principles.md`, returning `VERDICT: APPROVE` or `VERDICT: CHANGES_REQUESTED`.
   - If changes are requested, the *same* `developer` subagent addresses the feedback (up to 3 rounds before escalating to you).
   - Once **both** `verifier` passes and `reviewer` approves, Orchestrator creates a scoped conventional commit referencing `#<num>`.
6. **Full-Feature Review & Living Docs Check:** After all tasks are committed, `verifier` runs gates across every touched stack and `reviewer` (`pro`) audits the entire `git diff main...HEAD` for cross-service cohesion, OpenAPI/web type sync, security, best practices, and whether any living doc under `docs/` warrants a brief, high-level update (defaulting to skip for minor changes). Any code findings or warranted doc updates go through a final review + commit cycle.
7. **Push & Board Update:** Orchestrator pushes the branch (`git push -u origin <branch>`), moves the Project `#1` card to **`In review`**, and asks if you want a PR opened via `gh pr create`.

### Example: Delivering an Issue

**Your prompt:**
> Use `feature-delivery` to implement GitHub issue `#6`.

*(Tip: Once you've approved the Step 4 plan, if you want Antigravity to drive the multi-task dev/verify/review/commit loop persistently without stopping early, you can run it with the `/goal` command.)*

**What you'll see:**
1. Antigravity fetches issue `#6` (*User Identity & Google OAuth Authentication*), confirms it has `0` open `blocked_by` blockers, refreshes `main`, creates branch `feat/6-google-oauth-auth`, and moves `#6` to **`In progress`** on Project `#1`.
2. `architect` (`pro`) produces an ordered 4-task plan:
   - **Task 1:** Update `services/api/openapi.json` (`bearerAuth`, `GET /v1/me`, RFC 7807 `401`) and run `make web-api-types`.
   - **Task 2:** Add Go `TokenVerifier` + `RequireAuth` middleware and `internal/domains/users/` slice with table-driven `httptest` tests.
   - **Task 3:** Wire Firebase Auth / Google Sign-In in `apps/web/src/domains/auth/`, attach bearer tokens in `src/lib/http/request.ts`, and add mobile-first sign-in/sign-out UI + Vitest flows.
   - **Task 4:** Add Terraform Identity Platform config (`infra/`), Firebase Auth Emulator wiring, and `docs/local-development.md` updates.
3. **Approval pause:** Antigravity presents the 4-task plan and waits. You reply: *"Approved—go ahead."*
4. **Task-by-task loop:**
   - For **Task 2**, `developer` (`flash`) writes the Go middleware and `users` slice. `verifier` (`flash`) runs `gofmt`, `go vet`, `golangci-lint`, and `go test -race -v ./...` → `PASS`.
   - `reviewer` (`pro`) checks `git diff` against `.agents/rules/21-backend-go.md` and returns `VERDICT: CHANGES_REQUESTED` (e.g., *"Line 48 of `handler.go`: return `httperr.UnauthorizedResponse` with RFC 7807 `ProblemDetail` instead of `http.Error`"*).
   - Orchestrator forwards that exact feedback to the same `developer` subagent, which fixes it; `verifier` passes again; `reviewer` returns `VERDICT: APPROVE`.
   - Orchestrator commits: `feat(api): add bearer auth middleware and users domain slice (#6)` and moves on to Task 3.
5. **Full-feature review & push:** After Task 4 is committed, `verifier` runs all touched gates (`apps/web`, `services/api`, `infra/envs/dev` & `prod`) and `reviewer` (`pro`) audits `git diff main...HEAD`. Once approved, Orchestrator pushes `feat/6-google-oauth-auth`, moves `#6` to **`In review`** on Project `#1`, and summarizes all commits.

---

## 4. Practical Tips & Shortcuts

- **Start a fresh chat for a new issue:** Keep each planning or delivery run in its own conversation so context stays sharp and focused.
- **Override a model tier anytime:** Say *"use `pro` for `developer` on Task 2"* if a single task is unusually intricate (e.g., subtle auth middleware or complex state machines).
- **Invoke individual agents directly when you don't need the full playbook:**
  - *"Have `scout` trace where `StudySense` is mapped between Go and React."*
  - *"Have `verifier` run the frontend quality gates and design-system scan."*
  - *"Have `reviewer` audit my uncommitted changes against `.agents/rules/21-backend-go.md`."*
  - *"Have `feature-designer` critique the UX of the current Flashcards summary screen."*
- **Keep steering docs and rules current:** Whenever you establish a new architectural convention or product invariant, update `docs/design-principles.md` or the matching `.agents/rules/*.md` file so both `developer` and `reviewer` enforce it automatically going forward.
