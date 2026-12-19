---
name: feature-delivery
description: >-
  End-to-end interactive feature and bug delivery playbook for FluencyLab. Use
  when implementing a GitHub issue or project card from branch creation through
  architect planning (with user approval), iterative fast-agent development,
  high-thinking per-task code reviews, scoped commits, full-feature review, and
  pushing the feature branch.
---

# Feature Delivery Playbook

Run this 11-step sequence whenever implementing a GitHub issue, enhancement, or bug card. The primary agent acts as **Orchestrator** and owns all Git/GitHub operations; specialized subagents in `.agents/agents/` handle planning, coding, verification, and review.

## Roles & Model Tiers

Always pass these `Model` values to `invoke_subagent`:

| Subagent | `Model` | Ownership |
| :--- | :--- | :--- |
| `architect` | `pro` | Step 4: Cross-service architecture & task breakdown (read-only) |
| `developer` | `flash` | Steps 5 & 7: Implementing one task at a time and addressing feedback |
| `verifier` | `flash` | Steps 6 & 10: Running lint, typecheck, design-system scan, and test gates |
| `reviewer` | `pro` | Steps 6, 8 & 10: Per-task approval gate and full-feature review (read-only) |
| `scout` *(optional)* | `flash_lite` | Fast symbol/call-path tracing if needed before planning |
| `log-triage` *(optional)* | `flash` | Condensing noisy failure logs when a gate fails |

See [references/git-conventions.md](./references/git-conventions.md) for branch/commit rules and [references/review-checklist.md](./references/review-checklist.md) for the path-to-rule lookup table.

---

## Step-by-Step Procedure

### Step 1: Fetch the GitHub Issue or Project Card
Pinned repository & board: **`corey-sheerer/FluencyLab`**, Project **`#1`** (*FluencyLab Features and Bugs*, ID `PVT_kwHOFUlAGM4BwV0g`, `Status` field `PVTSSF_lAHOFUlAGM4BwV0gzhuShkE`).

- If given an issue number or URL, fetch full details and check for open native `blocked_by` dependencies:
  ```bash
  gh issue view <number> --repo corey-sheerer/FluencyLab --json number,title,body,labels,comments,state
  gh api repos/corey-sheerer/FluencyLab/issues/<number>/dependencies/blocked_by --jq '.[] | select(.state=="open") | "#\(.number) \(.title)"'
  ```
  If open blockers exist, warn the user and confirm before proceeding.
- If picking a card from the board, list Project `#1` items:
  ```bash
  gh project item-list 1 --owner corey-sheerer --format json
  ```
- Confirm requirements, acceptance criteria, and any linked specs in `docs/features/`.

### Step 2: Refresh `main`
- Verify the working tree is clean (`git status --short`). If uncommitted changes exist, stop and ask the user how to handle them before switching branches.
- Pull the latest `main`:
  ```bash
  git checkout main && git pull --ff-only
  ```

### Step 3: Create the Feature Branch
- Create a descriptive branch following [references/git-conventions.md](./references/git-conventions.md):
  ```bash
  git checkout -b feat/<issue-number>-<short-slug>
  ```
  *(Use `fix/<issue-number>-<short-slug>` for bug cards.)*
- Move the issue's Project `#1` card to **`In progress`** (`47fc9ee4`) once work begins:
  ```bash
  gh project item-edit --id "<project-item-id>" --project-id "PVT_kwHOFUlAGM4BwV0g" \
    --field-id "PVTSSF_lAHOFUlAGM4BwV0gzhuShkE" --single-select-option-id "47fc9ee4"
  ```

### Step 4: Plan & Get User Approval (**Hard Stop Gate**)
- Invoke `architect` (`Model: "pro"`) with the issue details, asking for an ordered list of small, independently committable tasks (`Task 1 .. Task N`), exact file paths, applicable `.agents/rules/*.md` files, acceptance criteria, and verification commands.
- Present the plan clearly to the user (including any open questions or assumptions).
- **STOP and wait for explicit user approval** before starting Step 5. Do not write application code until the user approves or adjusts the plan.

---

### Steps 5–9: Per-Task Development, Review & Commit Loop

Use `update_steps` to track the approved tasks. For each `Task k` in order:

#### Step 5: Implement Task `k`
- Invoke `developer` (`Model: "flash"`) with:
  - Task `k`'s exact goal, target files, and acceptance criteria
  - The exact `.agents/rules/*.md` paths for every stack touched by Task `k`
  - Instruction to run fast stack checks and NOT run `git commit` or `git push`

#### Step 6: Verify & Review Task `k`
1. **Deterministic verification first:** Invoke `verifier` (`Model: "flash"`) to run all `AGENTS.md` quality gates for the stacks touched by Task `k` (including the frontend design-system scan if `apps/web` changed).
   - If `verifier` reports `FAIL`, skip `reviewer` for now and go directly to Step 7 with the exact failures (optionally run `log-triage` if the failure log is very long).
2. **High-thinking code review:** Once `verifier` passes, invoke `reviewer` (`Model: "pro"`) with Task `k`'s acceptance criteria and the exact `.agents/rules/*.md` files for the touched stacks. `reviewer` inspects the uncommitted diff and returns `VERDICT: APPROVE` or `VERDICT: CHANGES_REQUESTED`.

#### Step 7: Address Feedback (Loop)
- If `verifier` failed or `reviewer` returned `CHANGES_REQUESTED`:
  - Send the exact blocking issues / failures to the **same** `developer` subagent using `send_message` so it preserves task context.
  - Re-run Step 6 (`verifier` -> `reviewer`).
  - **Retry cap:** After 3 review rounds on the same task without approval, pause and escalate the remaining blockers to the user.

#### Step 8: Commit Approved Task
- Only when **both** `verifier` returns `PASS` **and** `reviewer` returns `VERDICT: APPROVE`:
  - Inspect `git status --short` to make sure no stray or secret files are staged.
  - Stage and commit with a scoped conventional commit message referencing the issue (see [references/git-conventions.md](./references/git-conventions.md)).

#### Step 9: Continue to Next Task
- Report the completed commit briefly and proceed to `Task k+1` (Steps 5–8) until all planned tasks are committed.

---

### Step 10: Full-Feature Review & Living Docs Check
Once all tasks are committed:
1. Run `verifier` (`Model: "flash"`) across **every** stack touched anywhere in `git diff --name-only main...HEAD`.
2. Invoke `reviewer` (`Model: "pro"`) for a **full-feature review** of `git diff main...HEAD` against:
   - The original GitHub issue requirements and acceptance criteria
   - Every applicable rule file in `.agents/rules/` and `docs/design-principles.md`
   - Cross-service contract consistency (`services/api/openapi.json` <-> Go handlers <-> `apps/web/src/api/`)
   - Overall cohesion, security, test coverage, and coding best practices
   - **Living docs freshness (`docs/`):** Evaluate whether any high-value living doc under `docs/` needs a brief update per [references/review-checklist.md](./references/review-checklist.md). Default to skipping for minor fixes, UI polish, or internal refactors; avoid bloat or low-level code walkthroughs.
3. If `reviewer` returns `CHANGES_REQUESTED`, invoke `developer` (`Model: "flash"`) to address the findings, re-verify (`verifier`), re-review (`reviewer`), and create a follow-up fix commit before moving on.
4. **Docs update (only if warranted):** If the full-feature review identifies a meaningful `docs/` update (and if creating a new `docs/app_*.md` file, confirm briefly with the user first), invoke `developer` (`Model: "flash"`) for the minimal doc edit, have `reviewer` verify it stays concise and accurate, and commit it as a scoped `docs:` commit. Otherwise, record `"Docs check: no updates needed"`.

### Step 11: Final Commit Check & Push
- Confirm `git status --short` is clean and all commits are verified and approved.
- Push the feature branch to origin:
  ```bash
  git push -u origin <branch-name>
  ```
- Move the issue's Project `#1` card to **`In review`** (`df73e18b`):
  ```bash
  gh project item-edit --id "<project-item-id>" --project-id "PVT_kwHOFUlAGM4BwV0g" \
    --field-id "PVTSSF_lAHOFUlAGM4BwV0gzhuShkE" --single-select-option-id "df73e18b"
  ```
- Present a concise final summary: branch name, commits created, verification results, docs check outcome (updated files or "no updates needed"), and ask if the user wants a pull request opened with `gh pr create`.
