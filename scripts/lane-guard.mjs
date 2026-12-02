#!/usr/bin/env node
// Lane guard: a Claude Code PreToolUse hook that blocks edits outside the lane
// as they happen. The Gate (scripts/gate.mjs) checks the finished branch; this
// stops the agent early and tells it why, using the same rules (scripts/lane.mjs).
//
// Registered in .claude/settings.json for Edit, Write, MultiEdit and NotebookEdit.
// The runner sets FACTORY_SPEC to the spec for the run, e.g.
//   FACTORY_SPEC=specs/my-change.md
// Without FACTORY_SPEC this is not a factory run and the hook does nothing.
//
// For hooks, only exit code 2 blocks the tool call (any other failure code lets
// it through). So once FACTORY_SPEC is set, every error path below exits 2:
// if anything is unclear, the edit is refused.
//
// This does not see changes made through shell commands (sed -i, echo > file).
// The Gate is the backstop for those, and command guards are a separate hook.

import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const PATH_FIELD = { Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };

function block(message) {
  process.stderr.write(`Lane guard: ${message}\n`);
  process.exit(2);
}

const specEnv = process.env.FACTORY_SPEC;
if (!specEnv) process.exit(0); // not a factory run

process.on('uncaughtException', (e) => block(`internal error, so the edit was refused (${e.message}).`));
process.on('unhandledRejection', (e) => block(`internal error, so the edit was refused (${e?.message ?? e}).`));

// Resolve a path to where it really points, even if the file does not exist
// yet: follow symlinks on the deepest part that exists. A dangling symlink
// throws, which blocks.
function realResolve(p) {
  const rest = [];
  let cur = p;
  for (;;) {
    try {
      lstatSync(cur);
      break;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    rest.unshift(path.basename(cur));
    cur = parent;
  }
  return path.join(realpathSync(cur), ...rest);
}

let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  block('could not read the hook input, so the edit was refused.');
}

const tool = input?.tool_name;
if (typeof tool !== 'string' || !Object.hasOwn(PATH_FIELD, tool)) process.exit(0); // not an edit tool

const given = input.tool_input?.[PATH_FIELD[tool]];
if (typeof given !== 'string' || !given.trim()) block(`${tool} was called without a file path, so it was refused.`);

const { buildLane, checkPath, readAllowedPaths } = await import('./lane.mjs');

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
const cwd = path.resolve(input.cwd || root);

// The lane, from the run's spec.
const specPath = path.resolve(root, specEnv);
let specText;
try {
  specText = readFileSync(specPath, 'utf8');
} catch {
  block(`cannot read the spec ${specEnv}, so no edit is allowed.`);
}
const allowed = readAllowedPaths(specText);
if (allowed.error) block(`${specEnv}: ${allowed.error}`);
const specName = path.basename(specPath, '.md');
const built = buildLane(allowed.paths, specName);
if (built.errors) block(`the lane for ${specEnv} is not valid, so no edit is allowed:\n  - ${built.errors.join('\n  - ')}`);
const { lane } = built;

// Check the path as written, then where it really points (symlinks).
const abs = path.resolve(cwd, given);
const rel = path.relative(root, abs) || abs;
const logical = checkPath(abs, lane, root);
const real = logical.ok ? checkPath(realResolve(abs), lane, realpathSync(root)) : logical;

if (!real.ok) {
  const why = logical.ok ? `it resolves outside the lane through a symlink (${real.reason})` : logical.reason;
  block(
    `${tool} on "${rel}" is not allowed: ${why}.\n` +
      `  This run (${specName}) may only change: ${[...lane.allow, `${lane.runDir}/`].join(', ')}.\n` +
      '  Do not work around this with shell commands or symlinks: the Gate checks the whole branch at the end.\n' +
      '  If the change really needs another path, stop and say so in runs/' + specName + '/plan.md under "Blockers and open questions".',
  );
}
process.exit(0);
