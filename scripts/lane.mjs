// The "lane": which paths the agent may change for one spec.
// Shared by the Gate (scripts/gate.mjs) and, later, the PreToolUse lane guard,
// so both enforce exactly the same rule.
//
// The lane is the spec's `allowed_paths`, plus the run's own folder
// (runs/<spec-name>/), minus a fixed list of protected paths.
// Everything fails closed: anything unclear is outside the lane.

import path from 'node:path';

const posix = path.posix;

// The agent must never change these, whatever the spec says. They hold the
// hooks and settings, the spec itself (which holds allowed_paths), the
// factory's scripts, the agent's own instructions, and notes/ (written by people).
export const PROTECTED = ['.git', '.claude', 'specs', 'scripts', 'CLAUDE.md', 'notes'];

const GLOB_CHARS = /[*?[\]{}]/;

const under = (p, base) => p === base || p.startsWith(base + '/');

// ---- reading the spec ----

// Returns the non-empty `allowed_paths` entries from a spec's frontmatter.
export function readAllowedPaths(specText) {
  const fm = specText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return { error: 'No frontmatter found (the spec must start with a --- block).' };
  const out = [];
  let inList = false;
  for (const line of fm[1].split(/\r?\n/)) {
    if (/^\s*#/.test(line) || !line.trim()) continue;
    const item = line.match(/^\s+-\s*(.*)$/);
    if (item && inList) {
      const v = stripComment(item[1]);
      if (v) out.push(v);
      continue;
    }
    const kv = line.match(/^([A-Za-z_]+):/);
    if (kv) inList = kv[1] === 'allowed_paths';
  }
  return { paths: out };
}

function stripComment(v) {
  v = v.trim();
  const q = v.match(/^(["'])(.*?)\1/);
  if (q) return q[2].trim();
  return v.replace(/\s+#.*$/, '').trim();
}

// ---- paths ----

// Turn any path into a clean repo-relative one, or say why it cannot be.
// `root` (absolute) lets absolute paths inside the repo be accepted.
export function normalizePath(p, root) {
  let s = String(p ?? '').trim().replace(/\\/g, '/');
  if (!s) return { error: 'empty path' };
  if (s.includes('\0')) return { error: 'path contains a null byte' };
  if (posix.isAbsolute(s)) {
    if (!root) return { error: 'absolute path' };
    s = posix.relative(root.replace(/\\/g, '/'), posix.normalize(s));
  }
  s = posix.normalize(s).replace(/\/+$/, '');
  if (s === '' || s === '.') return { error: 'the repository root' };
  if (s === '..' || s.startsWith('../')) return { error: 'outside the repository' };
  return { path: s };
}

// ---- building the lane ----

// Validates the spec's entries. Returns { lane } or { errors }.
export function buildLane(allowedEntries, specName) {
  const errors = [];
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(specName)) {
    errors.push(`Spec name "${specName}" can only use letters, numbers, ".", "_" and "-".`);
  }
  if (!allowedEntries.length) errors.push('`allowed_paths` is empty: no path is allowed, so nothing can change.');
  const allow = [];
  for (const entry of allowedEntries) {
    if (GLOB_CHARS.test(entry)) {
      errors.push(`allowed_paths "${entry}": wildcards are not supported. List folders or exact files.`);
      continue;
    }
    const n = normalizePath(entry);
    if (n.error) {
      errors.push(`allowed_paths "${entry}": not allowed (${n.error}). Use a repo-relative folder or file.`);
      continue;
    }
    const hit = PROTECTED.find((b) => under(n.path, b));
    if (hit) {
      errors.push(`allowed_paths "${entry}": "${hit}" is protected and can never be allowed.`);
      continue;
    }
    allow.push(n.path);
  }
  if (errors.length) return { errors };
  return { lane: { allow, runDir: `runs/${specName}` } };
}

// ---- the check ----

// Is this path inside the lane? Returns { ok: true } or { ok: false, reason }.
export function checkPath(p, lane, root) {
  const n = normalizePath(p, root);
  if (n.error) return { ok: false, reason: `invalid path (${n.error})` };
  const rel = n.path;
  const hit = PROTECTED.find((b) => under(rel, b));
  if (hit) return { ok: false, reason: `protected path (${hit})` };
  if (under(rel, lane.runDir)) return { ok: true };
  if (lane.allow.some((a) => under(rel, a))) return { ok: true };
  return { ok: false, reason: 'outside allowed_paths' };
}
