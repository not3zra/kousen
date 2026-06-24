# Issue Tracker Configuration

**Tracker type:** GitHub Issues

**Repository:** `not3zra/kousen`

## Workflow

All issue operations use the GitHub CLI (`gh`):

- **Create issue:** `gh issue create --title "..." --body "..."`
- **List issues:** `gh issue list`
- **View issue:** `gh issue view <number>`
- **Close issue:** `gh issue close <number>`
- **Add labels:** `gh issue edit <number> --add-label "label-name"`

## Commands Reference

### Create an issue
```bash
gh issue create \
  --title "Feature: Add subtitle language selection" \
  --body "Description of the feature..." \
  --label "ready-for-agent"
```

### List open issues
```bash
gh issue list --state open
```

### View issue details
```bash
gh issue view 42
```

### Add triage label
```bash
gh issue edit 42 --add-label "needs-triage"
```

### Close as wontfix
```bash
gh issue close 42 --reason "not planned"
gh issue edit 42 --add-label "wontfix"
```

## Authentication

The `gh` CLI requires authentication. Ensure `gh auth status` succeeds before creating issues.
