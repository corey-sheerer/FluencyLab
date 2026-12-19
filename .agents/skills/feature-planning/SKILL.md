---
name: feature-planning
description: >-
  Collaborative feature and bug issue planning playbook for FluencyLab. Use when
  designing a new feature, enhancement, or bug fix from an idea through UX and
  codebase-fit analysis, user approval, creating structured GitHub issue(s) in
  corey-sheerer/FluencyLab, adding them to the "FluencyLab Features and Bugs"
  project board (Project #1), and wiring both native GitHub blocked-by
  dependencies and structured body links.
---

# Feature Planning & GitHub Issue Creation Playbook

Use this workflow whenever the user wants to design a new feature, shape an enhancement, or plan a non-trivial bug fix and add it to the **FluencyLab Features and Bugs** board (`corey-sheerer/FluencyLab`, Project `#1`).

The primary agent acts as **Orchestrator** and owns all GitHub CLI (`gh`) reads and writes. Subagents stay strictly read-only.

See:
- [references/github-project.md](./references/github-project.md) — Pinned repo, Project `#1` IDs, field/option IDs, and exact `gh` / `gh api` commands
- [references/issue-template.md](./references/issue-template.md) — Canonical FluencyLab issue structure matching `#6`–`#12`

---

## Roles & Model Tiers

| Subagent | `Model` | Ownership |
| :--- | :--- | :--- |
| `feature-designer` | `pro` | Product & UX design, learner flows, mobile-first ergonomics, efficiency, scope, acceptance criteria (read-only) |
| `architect` | `pro` | Codebase fit across `apps/web`, `services/api`, `agents/`, `infra/`; OpenAPI/schema impacts; technical dependencies & issue splitting (read-only) |
| `scout` *(optional)* | `flash_lite` | Fast symbol/route lookup if needed |

---

## Step-by-Step Procedure

### Step 1: Pull Live Board & Issue Context *(Orchestrator)*
Before designing, fetch current open issues and Project `#1` items so the new issue references real issue numbers, avoids duplicates, and spots prerequisites:
```bash
gh issue list --repo corey-sheerer/FluencyLab --state open --limit 50 --json number,title,labels
gh project item-list 1 --owner corey-sheerer --format json
```
*(Remember: `gh` requires network/auth, so if sandboxed execution reports auth/network failure, retry the `gh` command outside the sandbox.)*

### Step 2: Design UX, Product Fit & Efficiency *(`feature-designer`, `Model: "pro"`)*
Invoke `feature-designer` with:
- The user's feature idea or problem statement
- The list of open issues from Step 1 (so it understands active roadmap context)
- Instruction to ground the design in `docs/project-overview.md`, `docs/design-principles.md`, relevant `docs/features/*.md`, and existing UI/API patterns

### Step 3: Validate Codebase Fit & Technical Dependencies *(`architect`, `Model: "pro"`)*
For features touching multiple layers or depending on existing roadmap issues, invoke `architect` with `feature-designer`'s proposal + the open issue list to confirm:
- Exact codebase touchpoints (`apps/web`, `services/api`, `agents/`, `infra/`) and OpenAPI / Firestore / IAM implications
- Whether the work belongs in **1 issue** or should split into **2+ ordered issues**
- Which existing open issues (`#N`) are true blockers vs. follow-ups

*(For a small UI-only or single-file tweak, Step 3 can be skipped if `feature-designer` already verified the touchpoints.)*

### Step 4: Draft, Refine & Get User Approval *(Hard Stop Gate)*
Synthesize the design into one or more crisp draft GitHub issues following [references/issue-template.md](./references/issue-template.md). Present to the user:
1. Proposed issue title(s), label (`enhancement` or `bug`), suggested `Status` (`Backlog` if blocked, `Ready` if unblocked), and suggested `Priority` / `Size`
2. Summary of the UX flow, codebase fit, and efficiency/guardrail choices
3. Proposed **Dependency Graph** (which `#N` issues block this issue, and which issues this blocks)
4. Any open UX or scope questions / trade-offs

**STOP and wait for explicit user approval** (and iterate as needed) before creating anything on GitHub. Never call `gh issue create` or `gh project item-add` until the user approves the draft(s).

### Step 5: Create GitHub Issue(s), Pin to Project `#1` & Wire Dependencies *(Orchestrator)*
Once approved, execute in dependency order (blocking issues first if creating multiple):

1. **Create each issue** in `corey-sheerer/FluencyLab` using a markdown body matching [references/issue-template.md](./references/issue-template.md) (including the `## Dependencies & Out of Scope` section with `#N` links and reasons):
   ```bash
   gh issue create --repo corey-sheerer/FluencyLab --title "<title>" --label "<enhancement|bug>" --body-file <tmp-body-file>
   ```
2. **Add each issue to Project `#1` (`FluencyLab Features and Bugs`):**
   ```bash
   gh project item-add 1 --owner corey-sheerer --url "<issue-url>" --format json
   ```
3. **Set Project `#1` fields** using the pinned IDs in [references/github-project.md](./references/github-project.md):
   - Set **`Status`** to **`Backlog`** if the issue has open blockers, or **`Ready`** if it is immediately actionable.
   - Set **`Priority`** and **`Size`** if agreed during Step 4.
4. **Link native GitHub `blocked_by` dependencies** for every prerequisite issue `#B`:
   - Fetch the blocker's REST database `id`:
     ```bash
     gh api repos/corey-sheerer/FluencyLab/issues/<B> --jq .id
     ```
   - Attach the native `blocked_by` link (must use `-F` so `issue_id` is sent as an integer):
     ```bash
     gh api --method POST repos/corey-sheerer/FluencyLab/issues/<new-number>/dependencies/blocked_by -F issue_id=<blocker-db-id>
     ```

### Step 6: Hand Back
Report a concise summary with:
- Created issue number(s), title(s), and clickable GitHub URL(s)
- Project `#1` board placement (`Status`, plus `Priority`/`Size` if set)
- Native `blocked_by` links verified
- Note that any `Ready` issue can be implemented directly with the `feature-delivery` skill.
