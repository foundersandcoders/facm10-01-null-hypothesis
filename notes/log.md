# Log

Newest entry first. A few lines each: what was done, and what is next.

## 2 Dec 2026

- Merged: the Gate (PR 6), the lane guard (PR 7), the lane guard fail-closed fix (PR 8) and CI (PR 9).
- Added this `notes/` folder, recorded decisions 1 to 13 in `decisions.md`, and updated `CLAUDE.md` to the spec-file flow.
- Decision 13 (Mariya, in review of PR 10): agents may merge a pull request once a teammate has approved it and CI is green. This replaces decision 6.
- Still to check: run the live probe in PR 8's description once in a logged-in `claude` session.
- Next: command guards (including blocking `--approve`), then the stop hook, then tests for the spec checker, then the `factory run` runner and the reviewer agent.
