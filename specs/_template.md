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
rollback: revert           # revert | flag | migration | manual. How this change is undone. Details in the Rollback section.
---

# Summary

One or two sentences: what should change, and why. Write for someone who has not seen the request.

# Acceptance criteria

Each criterion must be something a person or a test can observe. Keep them numbered and stable:
the Build agent works to them, the test agent QAs against them, and the pull request reports a verdict for each ID.

- **AC1:** When <situation>, then <observable result>.
- **AC2:** When <situation>, then <observable result>.

# Evidence

How we will know each criterion has been met. The change is only done when every criterion has evidence that passes. The pull request reports a verdict for each ID, backed by this evidence.

For every criterion, say what proves it:

- **AC1:**
  - **Proof:** the test, browser check, command output or screenshot that shows it, for example "browser test: submit the form, the new row appears in the list".
  - **Expected result:** exactly what a pass looks like.
  - **Type:** `automated-test` | `browser-check` | `command-output` | `screenshot` | `manual`.
- **AC2:**
  - **Proof:**
  - **Expected result:**
  - **Type:**

Evidence is saved under `runs/<short-name>/evidence/` and named by criterion ID (for example `AC1-browser-check.png`), so the pull request can link to it. A criterion with no evidence, or with `manual` evidence that nobody has signed off, counts as not met.

# Observability

How we will know the change is working, or broken, once it is live. Fill in every part, or write "none" with a reason.

- **Logs:** what the change logs, at what level, and what a healthy line looks like.
- **Metrics or signals:** the counts, errors or timings to watch (for example error rate on the affected route).
- **How to check it:** the exact steps or command to confirm it works in staging, and what to look at after promotion to production.
- **Failure signal:** what we would see if it is going wrong, and the threshold that means "roll back".

# Rollback

How to undo the change safely if the signals above go bad. This must be possible without the agent.

- **Method:** matches `rollback` in the frontmatter. For `revert`, revert the merge commit. For `flag`, name the flag and its off value. For `migration`, point to the down migration. For `manual`, list the steps.
- **Steps:** the exact commands or actions, in order.
- **Data impact:** whether any data is changed or lost by the change, and whether rolling back restores it. Write "none" if there is no data impact.
- **Who decides:** who calls the rollback, and who carries it out.
- **Verify after rollback:** how to confirm the system is back to its previous state.

# Out of scope

Things the agent must not do, even if they look related.

- 

# Notes

Optional. Links, screenshots, constraints, or context the agent should read first.
