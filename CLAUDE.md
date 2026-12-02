# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

The repo is at an early stage. It holds the spec format (`specs/`), the spec checker, the Gate and the lane guard hook (`scripts/`), CI (`.github/workflows/ci.yml`), the team's notes (`notes/`) and the architecture diagram. There is no build or lint tooling yet. The runner (`factory run`), command guards, the stop hook and the review and test agents are **not built yet**. Do not assume any component below exists unless it is listed here.

Commands (Node 22, no dependencies):

- `node --test 'scripts/*.test.mjs'` runs the tests. CI (`.github/workflows/ci.yml`) runs the same command on every pull request and on `main`.
- `node scripts/check-spec.mjs specs/<name>.md` checks a spec is complete. A person adds `--approve --by "Name"` to approve it. Agents never run `--approve`.
- `node scripts/gate.mjs specs/<name>.md [--base origin/main] [--json]` is the Gate. Run it in the agent's branch. It exits 0 if every change is inside the lane, 1 on a stop (with the reason), 2 if it could not run. The path rules live in `scripts/lane.mjs` so the lane guard hook can reuse them.

The project (FACM10 "Null Hypothesis", project 1) is a **software factory**: an automated pipeline on the team box that turns an approved spec file into a draft pull request. The spreadsheet-to-app converter is its first pilot project, not the product.

`software-factory-architecture-diagram.png` is the design source. Where it differs from `notes/decisions.md` (for example, the diagram starts from a form and a GitHub issue), the decisions win. Check both before building any piece.

## Rules for agents

Always, in every session:

- Never approve a spec (`--approve`), approve a pull request, or push to `main`. People approve; work reaches `main` only through a merged pull request.
- You may merge a pull request only when a teammate has approved it on GitHub with no changes requested since, CI is green, and it is not a draft and has no conflicts (`notes/decisions.md`, decision 13). If any of these is not true, do not merge: say what is missing.
- `notes/` is written by people. Read `notes/decisions.md` for why things are the way they are, and change `notes/` only when the teammate you are working with asks you to.

During a factory run (`FACTORY_SPEC` is set), also:

- Change only the spec's `allowed_paths` and `runs/<name>/`. Never edit `.git/`, `.claude/`, `specs/`, `scripts/`, `CLAUDE.md` or `notes/`; the lane guard and the Gate enforce this.

## Intended architecture

**Flow.** A person writes a spec from `specs/_template.md`, with numbered acceptance criteria (`AC1`, `AC2`, ...). A person reviews it and approves it with the spec checker. The criteria are the contract. A person then starts a run with `factory run specs/<name>.md`. The runner does every step and holds the only key to GitHub; the agent never sees the token:

1. **Accept**: the runner checks that the spec is approved, sets `FACTORY_SPEC` for the hooks, and starts the loop.
2. **Build**: a coding agent in a Ralph loop (see below), with a fresh context each round. Between rounds it remembers only `runs/<name>/plan.md`.
3. **Gate**: stops work that touches files outside the spec's `allowed_paths` (`scripts/gate.mjs`).
4. **Write tests**: a second agent QAs the running branch in a browser against the acceptance criteria.
5. **Check**: runs the new and old tests, and runs each new test both before and after the change.
6. **Draft PR**: the runner opens a draft pull request with a verdict for each criterion, authored as the teammate who asked for the work. A reviewer agent reviews it and suggests improvements. The coding agent in step 2 makes and commits the changes for re-review. A teammate then reviews and approves it on GitHub. Once it is approved and CI is green, the teammate or an agent merges it.

A **Gate** stop ends the run and reports the reason to the person who started it. A **Check** failure sends work back to Build.

**Inside Build.** The coding agent reads *guides* at the start of every run: the spec, `runs/<name>/plan.md` (made from `specs/_plan-template.md`), the Ralph loop prompt, this `CLAUDE.md`, repo rules and skills. *Sensors* are set by the factory, not the agent, and are implemented as Claude Code hooks. During a run every hook fails closed: if it cannot run, the action is blocked.

- `PreToolUse`: a **lane guard** blocks edits to the wrong files (built: `scripts/lane-guard.mjs`), and **command guards** block dangerous commands such as `git push`, `gh` and `check-spec.mjs --approve` (not built yet).
- `PostToolUse`: lint after each edit.
- `Stop`: fast checks (types, lint and the related tests), architecture tests, and a check that nothing is left uncommitted. A failure goes straight back to the agent.
- Loop end (when the plan is finished): code review, and an early run of the Gate's rules.

The sensors are enforced by the harness, so don't put these rules only in prompts. Anything that must hold belongs in a hook.
