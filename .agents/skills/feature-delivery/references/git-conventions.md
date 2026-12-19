# Git & GitHub Conventions

Only the primary **Orchestrator** agent executes Git mutations (`checkout`, `pull`, `commit`, `push`) and `gh` write commands.

## Branch Naming
- Feature / enhancement: `feat/<issue-number>-<short-kebab-slug>` (e.g., `feat/42-vocabulary-filter`)
- Bug fix: `fix/<issue-number>-<short-kebab-slug>` (e.g., `fix/57-flashcard-retry-backoff`)
- Infra / chore: `chore/<issue-number>-<short-kebab-slug>`
- If no issue number exists, omit the number: `feat/<short-kebab-slug>`.

## Refreshing `main` (Step 2)
```bash
git status --short
git checkout main
git pull --ff-only
```
- Never run `git reset --hard` or discard uncommitted work without explicit user permission.

## Committing Approved Tasks (Steps 8 & 10)
Use concise Conventional Commits scoped to the stack or domain, referencing the issue number:
- `feat(api): add session archive endpoint (#42)`
- `feat(web): wire session archive button and retry banner (#42)`
- `fix(api): return 422 validation map for empty title (#57)`
- `test(web): cover retry backoff on 503 responses (#57)`
- `chore(infra): add secret accessor binding for audio service (#61)`
- `docs: update flashcard pipeline overview in app_flashcards (#62)`

Before committing:
1. Check `git status --short` and verify no `.env`, `*.tfstate*`, credentials, or untracked debug logs are included.
2. Stage only the files belonging to the approved task.
3. Commit with a clear message describing *why* and *what* changed.

## Pushing & Pull Requests (Step 11)
```bash
git push -u origin <branch-name>
```
- Only open a PR (`gh pr create`) if the user requests it or confirms after push.
- Never force-push (`git push --force`) to `main` or shared branches.
