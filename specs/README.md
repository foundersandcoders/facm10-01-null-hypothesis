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

## The Gate (allowed folders)

`node scripts/gate.mjs specs/<short-name>.md` checks everything the agent changed against the spec's `allowed_paths`. It looks at commits, uncommitted edits and untracked files, including deletions and both sides of a rename. Any change outside the lane is a stop, and the reason is printed.

- A folder (`src/app`) allows everything under it. A file (`docs/guide.md`) allows only that file. No wildcards.
- The run's own folder, `runs/<short-name>/`, is always allowed, so the agent can keep `plan.md` and evidence there.
- These are never allowed, even if listed: `.git/`, `.claude/`, `specs/`, `scripts/`, `CLAUDE.md` and `notes/`. The agent cannot change the spec, the hooks, the Gate or the team's notes. A spec that lists one of them is rejected.
- Symlinks and submodules are always a stop.
- An empty `allowed_paths` allows nothing, and the Gate refuses to run.
- The spec must already be in the base branch (`origin/main` by default), because any change to it counts as a change outside the lane.

## The lane guard (blocking as the agent works)

The Gate checks the finished branch. The lane guard, `scripts/lane-guard.mjs`, is a Claude Code PreToolUse hook (registered in `.claude/settings.json`) that checks each `Edit`, `Write`, `MultiEdit` and `NotebookEdit` before it runs, using the same rules from `scripts/lane.mjs`. A blocked call tells the agent which path was refused, what is allowed, and to record a real need for another path under "Blockers and open questions" in `plan.md`.

- The runner turns it on by setting `FACTORY_SPEC=specs/<short-name>.md` when it starts the agent. Without that variable the hook does nothing, so normal sessions are not affected.
- Once it is on, anything unclear blocks the edit: a missing or invalid spec, unreadable input, a call with no file path, or an internal error.
- The hook command itself fails closed too: `[ -z "$FACTORY_SPEC" ] || node ".../lane-guard.mjs" || exit 2`. Claude Code only blocks on exit 2, so if node cannot start the guard at all (for example `$CLAUDE_PROJECT_DIR` points at a folder without `scripts/`, as can happen in a worktree), the failure is turned into exit 2 and the edit is refused.
- It follows symlinks, so a link inside the lane that points outside it is blocked.
- It cannot see changes made through shell commands (`sed -i`, `echo > file`). The Gate catches those at the end, and command guards (a separate hook) will block the dangerous ones as they happen.
- The agent cannot switch it off: `.claude/` is protected, and the variable is set by the runner, not the agent.

## Checking and approving a spec

`node scripts/check-spec.mjs specs/<short-name>.md` checks that every section is filled out (no empty fields, no `<placeholders>`, every criterion has evidence, Observability and Rollback complete). It exits 1 and lists what is missing otherwise.

Once a person has reviewed the spec, `node scripts/check-spec.mjs specs/<short-name>.md --approve --by "Full Name"` re-runs the check and, only if it passes, sets `status: approved` and `approved_by` in the frontmatter. Commit that change in the spec's pull request so the approval is visible in review.
