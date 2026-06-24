# Triage Label Vocabulary

This repository uses the default label vocabulary for issue triage.

## Label Mapping

| Role | Label String | Meaning |
|------|--------------|---------|
| **Needs Triage** | `needs-triage` | Maintainer needs to evaluate this issue |
| **Needs Info** | `needs-info` | Waiting on reporter to provide more details |
| **Ready for Agent** | `ready-for-agent` | Fully specified, can be picked up by an AFK agent with no human context |
| **Ready for Human** | `ready-for-human` | Needs human implementation or decision-making |
| **Won't Fix** | `wontfix` | Will not be actioned |

## Usage in Triage Workflow

When the `triage` skill processes an issue, it applies these labels based on the issue state:

1. **New issue arrives** → Apply `needs-triage`
2. **Maintainer reviews** → 
   - Unclear? Apply `needs-info`
   - Fully specified? Apply `ready-for-agent` or `ready-for-human`
   - Not worth doing? Apply `wontfix` and close
3. **Reporter responds** → Remove `needs-info`, re-evaluate
4. **Agent picks up** → Remove `ready-for-agent`, implement
5. **Human picks up** → Remove `ready-for-human`, implement

## Creating Labels

If these labels don't exist in the repository, create them:

```bash
gh label create "needs-triage" --color "d73a4a" --description "Maintainer needs to evaluate"
gh label create "needs-info" --color "d876e3" --description "Waiting on reporter"
gh label create "ready-for-agent" --color "0e8a16" --description "Fully specified, AFK-ready"
gh label create "ready-for-human" --color "fbca04" --description "Needs human implementation"
gh label create "wontfix" --color "ffffff" --description "Will not be actioned"
```
