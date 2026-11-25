---
# SPEC TEMPLATE
# Copy this file to specs/<short-name>.md and fill it in.
# The runner reads this file as the contract for a run: `factory run specs/<short-name>.md`
# Files starting with an underscore are templates and are never run.

title: ""                  # Short name for the change, e.g. "Add cohort filter to learner list"
status: draft              # draft | approved. The runner refuses anything that is not "approved".
approved_by: ""            # Who approved it. Leave empty while status is draft.
target: ""                 # The repo or app this change is for, e.g. "foundersandcoders/some-app"
allowed_paths:             # The only folders or files the agent may edit.
  - ""                     # The lane guard and the Gate both enforce this list.
---

# Summary

One or two sentences: what should change, and why. Write for someone who has not seen the request.

# Acceptance criteria

Each criterion must be something a person or a test can observe. Keep them numbered and stable:
the Build agent works to them, the test agent QAs against them, and the pull request reports a verdict for each ID.

- **AC1:** When <situation>, then <observable result>.
- **AC2:** When <situation>, then <observable result>.

# Out of scope

Things the agent must not do, even if they look related.

- 

# Notes

Optional. Links, screenshots, constraints, or context the agent should read first.
