# Notes

This folder is for people. Factory runs never edit it: `notes` is a protected path in `scripts/lane.mjs`, so the lane guard blocks edits here during a run, the Gate stops any branch that changes it, and a spec cannot list it in `allowed_paths`. In an ordinary session, an agent edits it only when the teammate it is working with asks.

- `decisions.md`: decisions the team has made, and open questions. Add new decisions at the end and never renumber them.
- `log.md`: a short dated log of what was done and what is next. Newest entry first.
- `<your-name>-notes.md`: personal notes, one file each, for example `chris-notes.md`.

Change these files through a pull request like any other file.
