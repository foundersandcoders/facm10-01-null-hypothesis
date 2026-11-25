# Plan: <short-name>

<!--
Run memory for one spec. The agent copies this to runs/<short-name>/plan.md at the start of a run
and keeps it up to date. It is the only thing a fresh run reads besides the spec.

Rules for the agent:
- Rewrite and compress, do not append. Keep this file under about 100 lines, and always shorter than the context it summarises.
- Update it after each finished step and before the run ends, then commit it.
- Write facts and decisions, not a transcript of what you tried.
- At the start of a run, read the spec and this file, then continue from "Next step". Do not re-read old history.
-->

## Next step

One concrete action to take first when the run starts. Update this last, every time.

## Status

- **Spec:** specs/<short-name>.md
- **Branch:** 
- **Last updated:** 
- **State:** not started | in progress | blocked | ready for check

## Plan

A checklist of steps, each tied to the criteria it serves.

- [ ] Step one (AC1)
- [ ] Step two (AC1, AC2)

## Done

What is finished and verified. One line each, newest last. Name the files changed.

- 

## Decisions

Choices made and why, so a fresh run does not undo them or ask again.

- **Decision:** 
  **Why:** 

## Blockers and open questions

Anything stopping progress, or anything a person needs to answer. Empty if none.

- 

## Evidence so far

The status of each criterion and where its evidence is saved under `runs/<short-name>/evidence/`.

- **AC1:** not met | met, see `evidence/AC1-...`

## Read first

The few files a fresh run needs to open to continue, and nothing else.

- 
