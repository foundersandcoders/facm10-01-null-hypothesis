# TODO

- [x] Build gate to stop work outside the allowed folders - Joe (`scripts/gate.mjs`)
- [x] Lane guard: PreToolUse hook that reuses `scripts/lane.mjs` to block edits as they happen (`scripts/lane-guard.mjs`)
- [x] CI: run the tests on every pull request (`.github/workflows/ci.yml`)
- [x] `notes/` folder with the decision list and log (`notes/decisions.md`, `notes/log.md`)
- [ ] Command guards: PreToolUse hook on Bash that blocks dangerous commands, including `git push`, `gh` and `check-spec.mjs --approve`, and allows `gh pr merge` only for an approved, green pull request (decision 13) (the lane guard cannot see shell edits, the Gate catches them after the fact)
- [ ] Stop hook: run the checks and refuse an uncommitted tree, at most three times
- [ ] Tests for the spec checker (`scripts/check-spec.mjs`)
- [ ] Runner: `factory run specs/<name>.md` with caps and a fresh context each round
- [ ] Guide for writing tests? - Chris
- [ ] Guide for Check - run new and old tests
- [ ] Ralph loop prompt
- [ ] Repo rules
- [ ] Add skills? (TBC)
  - [ ] ...