# Decisions

Decisions the team has made about the software factory. Add new ones at the end, with the date. Never renumber: other notes and pull requests refer to these numbers. If a decision changes, add a new one that replaces it and say which one it replaces.

## 1. Build the factory first

The course tutor advised building the software factory first, so that it can solve different problems. The spreadsheet-to-app converter is the first pilot project, not the product.

## 2. A run starts from an approved spec file

A run starts with `factory run specs/<name>.md`. There is no cron job and no GitHub issue fetch. GitHub issues, triage labels and the issue form from the version 3 build plan are options for later.

## 3. The spec format

A spec has frontmatter (`title`, `status`, `approved_by`, `target`, `allowed_paths`, `rollback`) and sections for the summary, numbered acceptance criteria (`AC1`, `AC2` and so on), evidence, observability, rollback, out of scope and notes. See `specs/_template.md` and `specs/README.md`.

## 4. Run memory in plan.md

Each run keeps a short memory file, `runs/<name>/plan.md`. The agent rewrites it and keeps it under about 100 lines. A fresh run reads only the spec and that file.

## 5. Only the runner holds the GitHub token

The runner alone holds the GitHub token and opens the draft pull request. The agent never sees the token.

## 6. People merge, agents never do (replaced by decision 13)

Commits carry the requesting teammate as author. Agents never merge. A teammate reviews and merges on GitHub.

## 7. The lane

The folders an agent may change come from the spec's `allowed_paths`. The agent can never edit `.git`, `.claude`, `specs`, `scripts` or `CLAUDE.md` (and, from decision 10, `notes`).

## 8. Only people approve specs (2 Dec 2026)

Agents must never run `node scripts/check-spec.mjs ... --approve`. A command guard will block it, because the lane guard cannot see a change made through a script.

## 9. No repository admin work (2 Dec 2026)

We do without branch protection, CODEOWNERS enforcement and Actions secrets. Runs happen on the team box, not in GitHub Actions. Because nothing on GitHub stops a push to `main`, the protections are: the runner keeps the token from the agent, command guards block `git push` and `gh`, the lane guard fails closed, and people never merge their own pull requests.

## 10. notes/ is for people (2 Dec 2026)

`notes/` holds the team's log, these decisions and personal notes. It is a protected path, so no spec can let an agent edit it.

## 11. CI on every pull request (2 Dec 2026)

`.github/workflows/ci.yml` runs `node --test 'scripts/*.test.mjs'` on every pull request and on `main`. Without branch protection a red result does not block a merge, so reviewers check it is green before merging.

## 12. Hooks fail closed (2 Dec 2026)

During a factory run, a hook that cannot run must block, not allow. Claude Code only blocks on exit code 2, so each hook command turns any failure into exit 2 when `FACTORY_SPEC` is set (PR #8).

## 13. An agent may merge an approved pull request (2 Dec 2026, replaces decision 6)

An agent may merge a pull request, but only when all of these hold:

- a teammate (not an agent) has approved it on GitHub, and nobody has requested changes since,
- CI is green,
- it is not a draft, and it has no merge conflicts.

Commits still carry the requesting teammate as author, and agents still never push to `main` directly or approve a pull request themselves. Because `main` has no branch protection (decision 9), these conditions are the only thing between an agent and `main`, so the command guards must allow `gh pr merge` only when they hold and keep blocking every other `gh` and `git push` command.

# Open questions

- Does the course provide an API key, and what is the spending limit per run?
- Who approves specs, and who reviews changes to hooks and scripts? Name a person for each.
- `--max-turns` does not appear in `claude --help` (Claude Code 2.1.323). Test it before the loop runner relies on it, or cap rounds in the runner instead.
