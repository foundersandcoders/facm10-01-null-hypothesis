# Specs

A spec is the contract for one factory run. The runner starts a build from a spec file, not from a GitHub issue.

## How to write one

1. Copy `_template.md` to `specs/<short-name>.md`.
2. Fill in the frontmatter and the numbered acceptance criteria (`AC1`, `AC2`, ...).
3. Set `status: approved` and `approved_by` once the spec has been reviewed.

## Rules

- `status` must be `approved` before a run starts.
- `allowed_paths` lists every folder or file the agent may edit. Anything else stops the run.
- Criteria IDs (`AC1`, `AC2`, ...) never change once approved. Tests and the pull request verdicts refer to them.
- Files starting with `_` are templates and are not run.
