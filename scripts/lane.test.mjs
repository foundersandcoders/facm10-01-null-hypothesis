// Run with: node --test scripts/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLane, checkPath, normalizePath, readAllowedPaths } from './lane.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const GATE = resolve(here, 'gate.mjs');

// ---------- the path rules ----------

const laneFor = (allowed, name = 'change') => {
  const r = buildLane(allowed, name);
  assert.ok(r.lane, JSON.stringify(r.errors));
  return r.lane;
};
const ok = (lane, p, root) => checkPath(p, lane, root).ok;

test('reads allowed_paths, ignoring comments, quotes and the empty template entry', () => {
  const spec = [
    '---',
    'title: "x"',
    'allowed_paths:             # The only folders',
    '  - ""                     # template placeholder',
    '  - "src/app"              # a folder',
    "  - 'docs/guide.md'",
    '  - lib/                   # trailing slash',
    'rollback: revert',
    '  - not-in-the-list',
    '---',
    '# Summary',
  ].join('\n');
  assert.deepEqual(readAllowedPaths(spec).paths, ['src/app', 'docs/guide.md', 'lib/']);
});

test('a spec with no frontmatter is an error', () => {
  assert.ok(readAllowedPaths('# nothing').error);
});

test('folders match by prefix, exact files match exactly', () => {
  const lane = laneFor(['src/app', 'docs/guide.md']);
  assert.ok(ok(lane, 'src/app/index.js'));
  assert.ok(ok(lane, 'src/app/deep/er/file.js'));
  assert.ok(ok(lane, 'docs/guide.md'));
  assert.ok(!ok(lane, 'docs/other.md'));
  assert.ok(!ok(lane, 'src/other.js'));
});

test('a folder name that is only a prefix of another name does not match', () => {
  const lane = laneFor(['src']);
  assert.ok(!ok(lane, 'src2/file.js'));
  assert.ok(!ok(lane, 'src-old/file.js'));
  assert.ok(!ok(lane, 'srcfile'));
});

test('matching is case sensitive, so a different case is outside the lane', () => {
  const lane = laneFor(['src']);
  assert.ok(!ok(lane, 'SRC/file.js'));
});

test('../ traversal cannot escape the lane', () => {
  const lane = laneFor(['src']);
  assert.ok(!ok(lane, 'src/../secrets.txt'));
  assert.ok(!ok(lane, 'src/../../etc/passwd'));
  assert.ok(ok(lane, 'src/../src/file.js')); // resolves back inside
  assert.ok(!ok(lane, '../outside.js'));
});

test('absolute paths are only accepted inside the repo root', () => {
  const lane = laneFor(['src']);
  assert.ok(ok(lane, '/repo/src/file.js', '/repo'));
  assert.ok(!ok(lane, '/repo/other/file.js', '/repo'));
  assert.ok(!ok(lane, '/etc/passwd', '/repo'));
  assert.ok(!ok(lane, '/repo/src/file.js')); // no root given
});

test('backslashes and ./ are normalised', () => {
  const lane = laneFor(['./src/']);
  assert.ok(ok(lane, 'src\\file.js'));
  assert.ok(ok(lane, './src/file.js'));
});

test('the run folder is always allowed, other runs are not', () => {
  const lane = laneFor(['src'], 'change');
  assert.ok(ok(lane, 'runs/change/plan.md'));
  assert.ok(ok(lane, 'runs/change/evidence/AC1-browser-check.png'));
  assert.ok(!ok(lane, 'runs/other/plan.md'));
  assert.ok(!ok(lane, 'runs/change-2/plan.md'));
});

test('protected paths are never allowed', () => {
  const lane = laneFor(['src']);
  for (const p of ['.git/config', '.claude/settings.json', 'specs/change.md', 'scripts/gate.mjs', 'CLAUDE.md', 'notes/decisions.md']) {
    assert.equal(ok(lane, p), false, p);
  }
});

test('a spec cannot allow a protected path, the repo root, or wildcards', () => {
  for (const bad of ['scripts', 'scripts/gate.mjs', '.claude/hooks', 'specs', 'CLAUDE.md', 'notes', '.', '/', '..', '../x', 'src/*', '**', 'a?b', '/abs/path']) {
    assert.ok(buildLane([bad], 'change').errors, `should reject "${bad}"`);
  }
});

test('an empty allowed_paths allows nothing and is an error', () => {
  assert.ok(buildLane([], 'change').errors);
});

test('a spec name that could escape runs/ is rejected', () => {
  assert.ok(buildLane(['src'], '..').errors);
  assert.ok(buildLane(['src'], 'a/b').errors);
});

test('normalizePath reports why a path is rejected', () => {
  assert.ok(normalizePath('').error);
  assert.ok(normalizePath('.').error);
  assert.ok(normalizePath('a\0b').error);
  assert.equal(normalizePath('a/./b//c/').path, 'a/b/c');
});

// ---------- the Gate, run against real git repos ----------

const SPEC = (allowed) =>
  ['---', 'title: "t"', 'status: approved', 'allowed_paths:', ...allowed.map((a) => `  - ${a}`), 'rollback: revert', '---', '', '# Summary', 'x', ''].join('\n');

function sh(cwd, cmd, ...a) {
  const r = spawnSync(cmd, a, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `${cmd} ${a.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

// A repo with a base commit on `main` holding the spec, then a `work` branch.
function repo(allowed = ['src']) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-test-'));
  sh(dir, 'git', 'init', '-q', '-b', 'main');
  sh(dir, 'git', 'config', 'user.email', 't@example.com');
  sh(dir, 'git', 'config', 'user.name', 'Test');
  mkdirSync(join(dir, 'specs'));
  mkdirSync(join(dir, 'src'));
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'specs/change.md'), SPEC(allowed));
  writeFileSync(join(dir, 'src/a.js'), 'a\n');
  writeFileSync(join(dir, 'docs/guide.md'), 'g\n');
  sh(dir, 'git', 'add', '-A');
  sh(dir, 'git', 'commit', '-q', '-m', 'base');
  sh(dir, 'git', 'checkout', '-q', '-b', 'work');
  return dir;
}

function gate(dir, ...extra) {
  const r = spawnSync('node', [GATE, 'specs/change.md', '--base', 'main', ...extra], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

const commit = (dir) => {
  sh(dir, 'git', 'add', '-A');
  sh(dir, 'git', 'commit', '-q', '-m', 'work');
};

function withRepo(allowed, fn) {
  const dir = repo(allowed);
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('gate passes with no changes', () =>
  withRepo(['src'], (d) => {
    const r = gate(d);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /0 changed files/);
  }));

test('gate passes for committed changes inside the lane, and the run folder', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'src/a.js'), 'changed\n');
    writeFileSync(join(d, 'src/new.js'), 'new\n');
    mkdirSync(join(d, 'runs/change'), { recursive: true });
    writeFileSync(join(d, 'runs/change/plan.md'), 'plan\n');
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /3 changed files/);
  }));

test('gate stops a committed change outside the lane and names it', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'docs/guide.md'), 'sneaky\n');
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /docs\/guide\.md \(M\): outside allowed_paths/);
  }));

test('gate stops an uncommitted (unstaged) edit outside the lane', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'docs/guide.md'), 'sneaky\n');
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /docs\/guide\.md/);
  }));

test('gate stops a staged new file outside the lane', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'new.txt'), 'x\n');
    sh(d, 'git', 'add', 'new.txt');
    assert.equal(gate(d).code, 1);
  }));

test('gate stops an untracked file outside the lane', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'stray.txt'), 'x\n');
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /stray\.txt \(A\)/);
  }));

test('gate does not count ignored files', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'src/.gitignore'), 'cache.tmp\n');
    writeFileSync(join(d, 'src/cache.tmp'), 'x\n');
    commit(d);
    writeFileSync(join(d, 'src/more.tmp'), 'x\n'); // still inside the lane anyway
    assert.equal(gate(d).code, 0);
  }));

test('gate stops a deletion outside the lane', () =>
  withRepo(['src'], (d) => {
    unlinkSync(join(d, 'docs/guide.md'));
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /docs\/guide\.md \(D\)/);
  }));

test('gate stops a file moved out of the lane (both sides are checked)', () =>
  withRepo(['src'], (d) => {
    renameSync(join(d, 'src/a.js'), join(d, 'moved.js'));
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /moved\.js/);
  }));

test('gate stops a file moved into the lane from outside it', () =>
  withRepo(['src'], (d) => {
    renameSync(join(d, 'docs/guide.md'), join(d, 'src/guide.md'));
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /docs\/guide\.md \(D\)/);
  }));

test('gate stops a symlink, even inside the lane', () =>
  withRepo(['src'], (d) => {
    symlinkSync('/etc/passwd', join(d, 'src/link'));
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /src\/link \(A\): symlink/);
  }));

test('gate stops an untracked symlink inside the lane', () =>
  withRepo(['src'], (d) => {
    symlinkSync('/etc/passwd', join(d, 'src/link'));
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /symlink/);
  }));

test('gate stops any edit to the spec, because it holds allowed_paths', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'specs/change.md'), SPEC(['src', 'docs']));
    commit(d);
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /specs\/change\.md.*protected path \(specs\)/);
  }));

test('gate stops edits to hooks, scripts and CLAUDE.md', () =>
  withRepo(['src'], (d) => {
    mkdirSync(join(d, '.claude'));
    writeFileSync(join(d, '.claude/settings.json'), '{}\n');
    mkdirSync(join(d, 'scripts'));
    writeFileSync(join(d, 'scripts/x.mjs'), '\n');
    writeFileSync(join(d, 'CLAUDE.md'), '\n');
    const r = gate(d);
    assert.equal(r.code, 1);
    for (const p of ['.claude/settings.json', 'scripts/x.mjs', 'CLAUDE.md']) assert.match(r.out, new RegExp(p.replace('.', '\\.')));
  }));

test('gate lists every violation and allows the in-lane ones', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'src/a.js'), 'ok\n');
    writeFileSync(join(d, 'one.txt'), '1\n');
    writeFileSync(join(d, 'two.txt'), '2\n');
    const r = gate(d);
    assert.equal(r.code, 1);
    assert.match(r.out, /2 changes outside the lane/);
    assert.doesNotMatch(r.out, /src\/a\.js \(/);
  }));

test('--json gives a machine-readable result', () =>
  withRepo(['src'], (d) => {
    writeFileSync(join(d, 'one.txt'), '1\n');
    const r = gate(d, '--json');
    assert.equal(r.code, 1);
    const j = JSON.parse(r.out);
    assert.equal(j.ok, false);
    assert.deepEqual(j.violations.map((v) => v.path), ['one.txt']);
    assert.deepEqual(j.allowed, ['src', 'runs/change/']);
  }));

test('an empty allowed_paths is a spec error (exit 2), not a pass', () =>
  withRepo(['""'], (d) => {
    const r = gate(d);
    assert.equal(r.code, 2);
    assert.match(r.out, /allowed_paths. is empty/);
  }));

test('a spec that allows a protected path is a spec error (exit 2)', () =>
  withRepo(['scripts'], (d) => {
    const r = gate(d);
    assert.equal(r.code, 2);
    assert.match(r.out, /protected/);
  }));

test('a bad base ref is an error (exit 2), not a pass', () =>
  withRepo(['src'], (d) => {
    const r = spawnSync('node', [GATE, 'specs/change.md', '--base', 'nope'], { cwd: d, encoding: 'utf8' });
    assert.equal(r.status, 2);
  }));

test('usage errors exit 2', () => {
  const r = spawnSync('node', [GATE], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage/);
});

test('templates are refused', () => {
  const r = spawnSync('node', [GATE, 'specs/_template.md'], { cwd: resolve(here, '..'), encoding: 'utf8' });
  assert.equal(r.status, 2);
});
