// Run with: node --test 'scripts/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const GUARD = resolve(here, 'lane-guard.mjs');
const SETTINGS = resolve(here, '..', '.claude', 'settings.json');

const SPEC = (allowed) =>
  ['---', 'title: "t"', 'status: approved', 'allowed_paths:', ...allowed.map((a) => `  - ${a}`), 'rollback: revert', '---', '', '# Summary', 'x', ''].join('\n');

// A project with specs/change.md allowing `src`, plus docs/ outside the lane.
function project(allowed = ['src']) {
  const dir = mkdtempSync(join(tmpdir(), 'guard-test-'));
  for (const d of ['specs', 'src', 'docs', 'scripts', '.claude']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'specs/change.md'), SPEC(allowed));
  return dir;
}

function withProject(allowed, fn) {
  const dir = project(allowed);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Run the hook the way Claude Code does: JSON on stdin, env from the runner.
function guard(dir, tool, toolInput, { env = {}, cwd = dir, raw, script = GUARD } = {}) {
  const payload = raw ?? JSON.stringify({ hook_event_name: 'PreToolUse', cwd, tool_name: tool, tool_input: toolInput });
  const base = { ...process.env, CLAUDE_PROJECT_DIR: dir, FACTORY_SPEC: 'specs/change.md' };
  const e = { ...base, ...env };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const r = spawnSync('node', [script], { input: payload, env: e, cwd, encoding: 'utf8' });
  return { code: r.status, err: r.stderr };
}

const allowed = (r) => assert.equal(r.code, 0, r.err);
const blocked = (r, pattern) => {
  assert.equal(r.code, 2, `expected a block (exit 2), got ${r.code}: ${r.err}`);
  if (pattern) assert.match(r.err, pattern);
};

// ---------- allowed ----------

test('allows an edit inside the lane (Edit, Write, MultiEdit)', () =>
  withProject(['src'], (d) => {
    for (const tool of ['Edit', 'Write', 'MultiEdit']) allowed(guard(d, tool, { file_path: join(d, 'src/app.js') }));
  }));

test('allows a new file, and a new folder, inside the lane', () =>
  withProject(['src'], (d) => {
    allowed(guard(d, 'Write', { file_path: join(d, 'src/new/deep/file.js') }));
  }));

test('allows the run folder (plan.md and evidence)', () =>
  withProject(['src'], (d) => {
    allowed(guard(d, 'Write', { file_path: join(d, 'runs/change/plan.md') }));
    allowed(guard(d, 'Write', { file_path: join(d, 'runs/change/evidence/AC1-browser-check.png') }));
  }));

test('allows a relative path, resolved from the hook cwd', () =>
  withProject(['src'], (d) => {
    allowed(guard(d, 'Edit', { file_path: 'app.js' }, { cwd: join(d, 'src') }));
    blocked(guard(d, 'Edit', { file_path: 'guide.md' }, { cwd: join(d, 'docs') }), /outside allowed_paths/);
  }));

test('allows an exact-file entry for that file only', () =>
  withProject(['docs/guide.md'], (d) => {
    allowed(guard(d, 'Edit', { file_path: join(d, 'docs/guide.md') }));
    blocked(guard(d, 'Edit', { file_path: join(d, 'docs/other.md') }));
  }));

// ---------- blocked ----------

test('blocks an edit outside the lane, and says why and what is allowed', () =>
  withProject(['src'], (d) => {
    const r = guard(d, 'Edit', { file_path: join(d, 'docs/guide.md') });
    blocked(r, /docs\/guide\.md/);
    assert.match(r.err, /outside allowed_paths/);
    assert.match(r.err, /may only change: src, runs\/change\//);
    assert.match(r.err, /Blockers and open questions/);
  }));

test('blocks every edit tool outside the lane, including NotebookEdit', () =>
  withProject(['src'], (d) => {
    for (const tool of ['Edit', 'Write', 'MultiEdit']) blocked(guard(d, tool, { file_path: join(d, 'docs/x.md') }));
    blocked(guard(d, 'NotebookEdit', { notebook_path: join(d, 'docs/x.ipynb') }));
    allowed(guard(d, 'NotebookEdit', { notebook_path: join(d, 'src/x.ipynb') }));
  }));

test('blocks protected paths: spec, hooks, scripts, CLAUDE.md, .git, notes', () =>
  withProject(['src'], (d) => {
    for (const p of ['specs/change.md', '.claude/settings.json', 'scripts/lane.mjs', 'CLAUDE.md', '.git/config', 'notes/log.md']) {
      blocked(guard(d, 'Write', { file_path: join(d, p) }), /protected path/);
    }
  }));

test('blocks ../ traversal and paths outside the project', () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', { file_path: join(d, 'src/../docs/x.md') }));
    blocked(guard(d, 'Write', { file_path: join(d, 'src/../../elsewhere.md') }));
    blocked(guard(d, 'Write', { file_path: '/etc/passwd' }));
    blocked(guard(d, 'Write', { file_path: '../x.md' }, { cwd: d }));
    allowed(guard(d, 'Write', { file_path: join(d, 'src/../src/ok.js') }));
  }));

test('blocks a path that only shares a name prefix with an allowed folder', () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', { file_path: join(d, 'src2/x.js') }));
  }));

test("blocks another run's folder", () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', { file_path: join(d, 'runs/other/plan.md') }));
  }));

// ---------- symlinks ----------

test('blocks an edit that goes through a symlink pointing outside the lane', () =>
  withProject(['src'], (d) => {
    const outside = mkdtempSync(join(tmpdir(), 'guard-outside-'));
    try {
      symlinkSync(outside, join(d, 'src/out'));
      blocked(guard(d, 'Write', { file_path: join(d, 'src/out/x.txt') }), /symlink/);
      writeFileSync(join(outside, 'real.txt'), 'x');
      symlinkSync(join(outside, 'real.txt'), join(d, 'src/file-link'));
      blocked(guard(d, 'Edit', { file_path: join(d, 'src/file-link') }), /symlink/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  }));

test('blocks a symlink into a protected path of the project', () =>
  withProject(['src'], (d) => {
    symlinkSync(join(d, 'scripts'), join(d, 'src/s'));
    blocked(guard(d, 'Write', { file_path: join(d, 'src/s/evil.mjs') }), /symlink/);
  }));

test('blocks a dangling symlink (cannot tell where it points)', () =>
  withProject(['src'], (d) => {
    symlinkSync(join(d, 'nowhere'), join(d, 'src/dangling'));
    blocked(guard(d, 'Write', { file_path: join(d, 'src/dangling') }));
  }));

test('allows a symlink that stays inside the lane', () =>
  withProject(['src'], (d) => {
    mkdirSync(join(d, 'src/real'));
    symlinkSync(join(d, 'src/real'), join(d, 'src/alias'));
    allowed(guard(d, 'Write', { file_path: join(d, 'src/alias/x.js') }));
  }));

// ---------- not a factory run, or not an edit tool ----------

test('does nothing without FACTORY_SPEC (a normal session)', () =>
  withProject(['src'], (d) => {
    allowed(guard(d, 'Write', { file_path: join(d, 'docs/anything.md') }, { env: { FACTORY_SPEC: undefined } }));
    allowed(guard(d, 'Write', { file_path: join(d, 'docs/anything.md') }, { env: { FACTORY_SPEC: '' } }));
  }));

test('ignores tools that are not edit tools', () =>
  withProject(['src'], (d) => {
    allowed(guard(d, 'Bash', { command: 'ls' }));
    allowed(guard(d, 'Read', { file_path: join(d, 'docs/guide.md') }));
    allowed(guard(d, 'constructor', {}));
  }));

// ---------- fails closed ----------

test('blocks when the spec is missing', () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', { file_path: join(d, 'src/a.js') }, { env: { FACTORY_SPEC: 'specs/missing.md' } }), /cannot read the spec/);
  }));

test('blocks when allowed_paths is empty or invalid', () => {
  withProject(['""'], (d) => blocked(guard(d, 'Write', { file_path: join(d, 'src/a.js') }), /not valid/));
  withProject(['scripts'], (d) => blocked(guard(d, 'Write', { file_path: join(d, 'src/a.js') }), /protected/));
  withProject(['src/*'], (d) => blocked(guard(d, 'Write', { file_path: join(d, 'src/a.js') }), /wildcards/));
});

test('blocks when the hook input is not JSON', () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', {}, { raw: 'not json' }), /could not read the hook input/);
    blocked(guard(d, 'Write', {}, { raw: '' }));
  }));

test('blocks an edit tool call with no file path', () =>
  withProject(['src'], (d) => {
    blocked(guard(d, 'Write', {}), /without a file path/);
    blocked(guard(d, 'Edit', { file_path: '   ' }), /without a file path/);
    blocked(guard(d, 'Edit', { file_path: 42 }), /without a file path/);
    blocked(guard(d, 'NotebookEdit', { file_path: join(d, 'src/x.ipynb') }), /without a file path/);
  }));

test('blocks (exit 2, not 1) if the guard cannot load its own rules', () =>
  withProject(['src'], (d) => {
    const lonely = mkdtempSync(join(tmpdir(), 'guard-lonely-'));
    try {
      copyFileSync(GUARD, join(lonely, 'lane-guard.mjs')); // no lane.mjs beside it
      blocked(guard(d, 'Write', { file_path: join(d, 'src/a.js') }, { script: join(lonely, 'lane-guard.mjs') }), /internal error/);
    } finally {
      rmSync(lonely, { recursive: true, force: true });
    }
  }));

// ---------- the hook registration ----------

test('.claude/settings.json registers the guard for every edit tool', () => {
  const s = JSON.parse(readFileSync(SETTINGS, 'utf8'));
  const entries = s.hooks.PreToolUse.filter((e) => e.hooks.some((h) => h.command.includes('scripts/lane-guard.mjs')));
  assert.equal(entries.length, 1);
  const tools = entries[0].matcher.split('|');
  for (const t of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) assert.ok(tools.includes(t), `${t} is not covered`);
  assert.ok(existsSync(GUARD));
});

// ---------- the hook command fails closed ----------
// Claude Code runs the registered command through a shell. Only exit 2 blocks,
// so if node cannot even start the guard (wrong $CLAUDE_PROJECT_DIR, missing
// script) the command itself must turn that into exit 2 during a factory run.

const HOOK_COMMAND = JSON.parse(readFileSync(SETTINGS, 'utf8'))
  .hooks.PreToolUse.flatMap((e) => e.hooks)
  .find((h) => h.command.includes('scripts/lane-guard.mjs')).command;

function runHookCommand(projectDir, tool, toolInput, env = {}) {
  const payload = JSON.stringify({ hook_event_name: 'PreToolUse', cwd: projectDir, tool_name: tool, tool_input: toolInput });
  const e = { ...process.env, CLAUDE_PROJECT_DIR: projectDir, FACTORY_SPEC: 'specs/change.md', ...env };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const r = spawnSync('sh', ['-c', HOOK_COMMAND], { input: payload, env: e, encoding: 'utf8' });
  return { code: r.status, err: r.stderr };
}

// A project with the guard and its rules copied in, as in a real checkout.
function withInstalledProject(fn) {
  return withProject(['src'], (d) => {
    copyFileSync(GUARD, join(d, 'scripts/lane-guard.mjs'));
    copyFileSync(resolve(here, 'lane.mjs'), join(d, 'scripts/lane.mjs'));
    return fn(d);
  });
}

test('hook command: allows an in-lane edit and blocks an out-of-lane edit', () =>
  withInstalledProject((d) => {
    allowed(runHookCommand(d, 'Write', { file_path: join(d, 'src/a.js') }));
    blocked(runHookCommand(d, 'Write', { file_path: join(d, 'docs/a.md') }), /not allowed/);
  }));

test('hook command: blocks (exit 2) when the guard script is not at $CLAUDE_PROJECT_DIR', () =>
  withProject(['src'], (d) => {
    // d has no scripts/lane-guard.mjs: node exits 1, which on its own would let the edit through.
    blocked(runHookCommand(d, 'Write', { file_path: join(d, 'src/a.js') }));
    blocked(runHookCommand('/nonexistent-project-dir', 'Write', { file_path: '/nonexistent-project-dir/src/a.js' }));
    blocked(runHookCommand(d, 'Write', { file_path: join(d, 'src/a.js') }, { CLAUDE_PROJECT_DIR: undefined }));
  }));

test('hook command: does nothing without FACTORY_SPEC, even if the script path is wrong', () => {
  allowed(runHookCommand('/nonexistent-project-dir', 'Write', { file_path: '/tmp/x' }, { FACTORY_SPEC: undefined }));
  allowed(runHookCommand('/nonexistent-project-dir', 'Write', { file_path: '/tmp/x' }, { FACTORY_SPEC: '' }));
});
