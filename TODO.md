# TODO

- [x] Build gate to stop work outside the allowed folders - Joe (`scripts/gate.mjs`)
- [x] Lane guard: PreToolUse hook that reuses `scripts/lane.mjs` to block edits as they happen (`scripts/lane-guard.mjs`)
- [ ] Command guards: PreToolUse hook on Bash that blocks dangerous commands (the lane guard cannot see shell edits, the Gate catches them after the fact)
- [ ] Guide for writing tests? - Chris
- [ ] Guide for Check - run new and old tests
- [ ] Ralph loop prompt
- [ ] Repo rules
- [ ] Add skills? (TBC)
  - [ ] ...