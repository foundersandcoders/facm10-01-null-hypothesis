# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

The repo is at an early stage. It holds the spec format (`specs/`), the spec checker, the Gate and the lane guard hook (`scripts/`), and the architecture diagram. There is no build or lint tooling yet. Do not assume any of the other components below are already implemented.

Commands (Node 22, no dependencies):

- `node --test 'scripts/*.test.mjs'` runs the tests. CI (`.github/workflows/ci.yml`) runs the same command on every pull request and on `main`.
- `node scripts/check-spec.mjs specs/<name>.md` checks a spec is complete (add `--approve --by "Name"` to approve it).
- `node scripts/gate.mjs specs/<name>.md [--base origin/main] [--json]` is the Gate. Run it in the agent's branch. It exits 0 if every change is inside the lane, 1 on a stop (with the reason), 2 if it could not run. The path rules live in `scripts/lane.mjs` so the lane guard hook can reuse them.

The project (FACM10 "Null Hypothesis", project 1) is a **software factory**: an automated pipeline on the team box that turns approved GitHub issues into draft pull requests. `software-factory-architecture-diagram.png` is the design source of truth. Check it before building any piece.

## Intended architecture (from the diagram)

**Flow.** A learner or staff member requests a change through a form. Izaak writes the issue and approves it. The issue's numbered acceptance criteria are the contract. The factory runner then does every step and holds the only key to GitHub:

1. **Accept**: a script that can be run to initiate the loop.
2. **Build**: a coding agent in a Ralph loop (see below).
3. **Gate**: stops work that touches files outside the allowed folders.
4. **Write tests**: a second agent QAs the running branch in a browser against the acceptance criteria.
5. **Check**: runs the new and old tests, and runs each new test both before and after the change.
6. **Draft PR**: the change with a verdict for each criterion. An agent reviews it and suggests improvements. The coding agent in step 2 makes and commits the changes for re-review. On approval the PR is merged.

A **Gate** stop ends the job and reports the reason back on the issue. A **Check** failure sends work back to Build.

**Inside Build.** The coding agent reads *guides* at the start of every run: Spec, Plan (a checklist), the Ralph loop prompt, this `CLAUDE.md`, repo rules and skills. *Sensors* are set by the factory, not the agent, and are implemented as Claude Code hooks:

- `PreToolUse`: a **lane guard** blocks edits to the wrong files, and **command guards** block dangerous commands.
- `PostToolUse`: lint after each edit.
- `Stop`: fast checks (types, lint and the related tests), architecture tests, and a check that nothing is left uncommitted. A failure goes straight back to the agent.
- Loop end (when the plan is finished): code review, and an early run of the Gate's rules.

The sensors are enforced by the harness, so don't put these rules only in prompts. Anything that must hold belongs in a hook.
