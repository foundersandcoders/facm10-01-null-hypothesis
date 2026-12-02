# Specs

A spec is the contract for one factory run. The runner starts a build from a spec file, not from a GitHub issue.

## How to write one

1. Copy `_template.md` to `specs/<short-name>.md`.
2. Fill in the frontmatter and the numbered acceptance criteria (`AC1`, `AC2`, ...).
3. Set `status: approved` and `approved_by` once the spec has been reviewed.

## Run memory (plan.md)

Context fills up on long runs. To keep it small, each run keeps a short memory file at `runs/<short-name>/plan.md`, made from `_plan-template.md`.

- The agent writes the plan, what is done, and the decisions it has made, and updates the file after each finished step and before the run ends.
- The file is rewritten and compressed, not appended to, so it is always shorter than the context it came from (aim for under about 100 lines).
- A run can end at any point. The next run starts with a fresh context, reads only the spec and `plan.md`, and continues from "Next step".
- `plan.md` is committed with the work, so nothing is lost if the workspace is cleaned up.

## Rules

- `status` must be `approved` before a run starts.
- `allowed_paths` lists every folder or file the agent may edit. Anything else stops the run.
- `rollback` must be one of `revert`, `flag`, `migration` or `manual`, and the Rollback section must explain how.
- Every acceptance criterion needs an entry in the Evidence section. Without passing evidence, the criterion is not met and the run is not done.
- The Evidence, Observability and Rollback sections are required. Write "none" with a reason if a part does not apply.
- Criteria IDs (`AC1`, `AC2`, ...) never change once approved. Tests and the pull request verdicts refer to them.
- Files starting with `_` are templates and are not run.

## Checking and approving a spec

`node scripts/check-spec.mjs specs/<short-name>.md` checks that every section is filled out (no empty fields, no `<placeholders>`, every criterion has evidence, Observability and Rollback complete). It exits 1 and lists what is missing otherwise.

Once a person has reviewed the spec, `node scripts/check-spec.mjs specs/<short-name>.md --approve --by "Full Name"` re-runs the check and, only if it passes, sets `status: approved` and `approved_by` in the frontmatter. Commit that change in the spec's pull request so the approval is visible in review.
