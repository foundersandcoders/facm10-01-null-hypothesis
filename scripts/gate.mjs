#!/usr/bin/env node
// The Gate: stop work outside the allowed folders.
//
//   node scripts/gate.mjs specs/my-change.md
//   node scripts/gate.mjs specs/my-change.md --base origin/main --json
//
// Run it from inside the branch the agent worked on. It compares everything
// changed since the branch left --base (default origin/main): commits, staged
// and unstaged edits, and untracked files. Deleted files and both sides of a
// rename are checked, and symlinks and submodules are always a stop.
// It looks at the result of the work, so it also catches changes made through
// shell commands that a file-edit hook cannot see.
//
// Exit 0: every change is inside the lane.
// Exit 1: a stop. The reason is printed (or returned with --json).
// Exit 2: could not run (bad usage, bad spec, not a git repository).

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { buildLane, checkPath, readAllowedPaths } from './lane.mjs';

const USAGE = 'Usage: node scripts/gate.mjs specs/<name>.md [--base <ref>] [--json]';

let json = false;
function fail(msg) {
  if (json) console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  else console.error(msg);
  process.exit(2);
}

// ---- args ----
const args = process.argv.slice(2);
json = args.includes('--json');
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : 'origin/main';
if (baseIdx >= 0 && (!base || base.startsWith('--'))) fail(`--base needs a git ref. ${USAGE}`);
const file = args.find((a, i) => !a.startsWith('--') && (baseIdx < 0 || i !== baseIdx + 1));
if (!file) fail(USAGE);

// ---- the spec ----
const specPath = resolve(file);
if (!existsSync(specPath)) fail(`File not found: ${file}`);
if (!specPath.endsWith('.md')) fail('A spec must be a .md file.');
if (basename(specPath).startsWith('_')) fail('Files starting with "_" are templates, not specs.');
if (basename(dirname(specPath)) !== 'specs') fail('The spec must be directly inside the specs/ folder.');

const allowed = readAllowedPaths(readFileSync(specPath, 'utf8'));
if (allowed.error) fail(allowed.error);
const specName = basename(specPath, '.md');
const built = buildLane(allowed.paths, specName);
if (built.errors) fail(`Cannot build the lane from ${file}:\n${built.errors.map((e) => `  - ${e}`).join('\n')}`);
const { lane } = built;

// ---- git ----
function git(cwd, ...a) {
  try {
    return execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const detail = (e.stderr || e.message || '').toString().trim();
    fail(`git ${a.join(' ')} failed${detail ? `: ${detail}` : '.'}`);
  }
}

const root = git(dirname(specPath), 'rev-parse', '--show-toplevel').trim();
const mergeBase = git(root, 'merge-base', base, 'HEAD').trim();

// Changed tracked files: working tree against where the branch started.
// --no-renames reports a rename as a delete plus an add, so both paths are checked.
const changes = new Map(); // path -> { status, modes: [] }
const raw = git(root, 'diff', '--raw', '-z', '--no-renames', '--no-ext-diff', mergeBase).split('\0');
for (let i = 0; i < raw.length; i++) {
  const m = raw[i].match(/^:(\d{6}) (\d{6}) \S+ \S+ ([A-Z])/);
  if (!m) continue;
  const p = raw[++i];
  changes.set(p, { status: m[3], modes: [m[1], m[2]] });
}
// New files not yet added to git.
for (const p of git(root, 'ls-files', '--others', '--exclude-standard', '-z').split('\0')) {
  if (!p || changes.has(p)) continue;
  let link = false;
  try {
    link = lstatSync(join(root, p)).isSymbolicLink();
  } catch {}
  changes.set(p, { status: 'A', modes: link ? ['000000', '120000'] : [] });
}

// ---- decide ----
const violations = [];
for (const [p, { status, modes }] of [...changes].sort(([a], [b]) => (a < b ? -1 : 1))) {
  let reason = null;
  if (modes.includes('120000')) reason = 'symlink (can point outside the lane)';
  else if (modes.includes('160000')) reason = 'submodule';
  else {
    const r = checkPath(p, lane, root);
    if (!r.ok) reason = r.reason;
  }
  if (reason) violations.push({ path: p, status, reason });
}

const result = {
  ok: violations.length === 0,
  spec: file,
  base,
  mergeBase,
  allowed: [...lane.allow, `${lane.runDir}/`],
  changed: changes.size,
  violations,
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else if (result.ok) {
  console.log(`✓ Gate passed: ${changes.size} changed file${changes.size === 1 ? '' : 's'}, all inside the lane.`);
} else {
  const n = violations.length;
  console.error(`✗ Gate stop: ${n} change${n === 1 ? '' : 's'} outside the lane (${file}):`);
  for (const v of violations) console.error(`  - ${v.path} (${v.status}): ${v.reason}`);
  console.error(`  Allowed: ${result.allowed.join(', ')}`);
}
process.exit(result.ok ? 0 : 1);
