# Pinned GitHub Repo & Project Board Reference

## Repository & Project Identifiers

| Setting | Value |
| :--- | :--- |
| **Repository** | `corey-sheerer/FluencyLab` |
| **Project Owner** | `corey-sheerer` |
| **Project Title** | `FluencyLab Features and Bugs` |
| **Project Number** | `1` |
| **Project Node ID** | `PVT_kwHOFUlAGM4BwV0g` |
| **Project URL** | `https://github.com/users/corey-sheerer/projects/1` |

## Single-Select Field & Option IDs

### `Status` (`PVTSSF_lAHOFUlAGM4BwV0gzhuShkE`)
| Option | Option ID | When to Use |
| :--- | :--- | :--- |
| `Backlog` | `f75ad846` | New issue has open `blocked_by` dependencies or is queued for later |
| `Ready` | `61e4505c` | Unblocked, scoped, and ready for `feature-delivery` |
| `In progress` | `47fc9ee4` | Active feature branch underway in `feature-delivery` |
| `In review` | `df73e18b` | Feature branch pushed / PR awaiting final review & merge |
| `Done` | `98236657` | Merged and closed |

### `Priority` (`PVTSSF_lAHOFUlAGM4BwV0gzhuSm1I`)
| Option | Option ID |
| :--- | :--- |
| `P0` | `79628723` |
| `P1` | `0a877460` |
| `P2` | `da944a9c` |

### `Size` (`PVTSSF_lAHOFUlAGM4BwV0gzhuSm1M`)
| Option | Option ID |
| :--- | :--- |
| `XS` | `6c6483d2` |
| `S` | `f784b110` |
| `M` | `7515a9f1` |
| `L` | `817d0097` |
| `XL` | `db339eb2` |

---

## Standard `gh` Commands

### Inspect Open Issues & Board
```bash
gh issue list --repo corey-sheerer/FluencyLab --state open --limit 50 --json number,title,labels
gh project item-list 1 --owner corey-sheerer --format json
```

### Create Issue & Add to Project `#1`
```bash
gh issue create --repo corey-sheerer/FluencyLab \
  --title "<Title>" \
  --label "enhancement" \
  --body-file /tmp/issue-body.md

gh project item-add 1 --owner corey-sheerer \
  --url "https://github.com/corey-sheerer/FluencyLab/issues/<num>" \
  --format json
```

### Set Project `#1` Status (or Priority / Size)
```bash
gh project item-edit \
  --id "<project-item-id>" \
  --project-id "PVT_kwHOFUlAGM4BwV0g" \
  --field-id "PVTSSF_lAHOFUlAGM4BwV0gzhuShkE" \
  --single-select-option-id "<option-id>"
```

### Link Native GitHub `blocked_by` Dependency
First look up the blocking issue's REST database `id` (integer, **not** the issue number):
```bash
gh api repos/corey-sheerer/FluencyLab/issues/<blocker-number> --jq .id
```
Then attach the dependency to the blocked issue using `-F` (typed integer):
```bash
gh api --method POST \
  repos/corey-sheerer/FluencyLab/issues/<blocked-issue-number>/dependencies/blocked_by \
  -F issue_id=<blocker-db-id>
```
Verify linked blockers:
```bash
gh api repos/corey-sheerer/FluencyLab/issues/<blocked-issue-number>/dependencies/blocked_by --jq '.[].number'
```
