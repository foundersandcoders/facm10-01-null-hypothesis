#!/usr/bin/env node
// Check that a spec in the root of specs/ is completely filled out, and
// optionally mark it approved.
//
//   node scripts/check-spec.mjs specs/my-change.md
//   node scripts/check-spec.mjs specs/my-change.md --approve --by "Chris Reid"
//
// Check only: exit 0 if complete, 1 if anything is missing.
// With --approve --by "<name>": if the check passes, set `status: approved`
// and `approved_by: "<name>"` in the frontmatter (the fields the runner reads).
// Nothing is written if the check fails.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

const ROLLBACKS = ['revert', 'flag', 'migration', 'manual'];
const EVIDENCE_TYPES = ['automated-test', 'browser-check', 'command-output', 'screenshot', 'manual'];
const REQUIRED_SECTIONS = ['Summary', 'Acceptance criteria', 'Evidence', 'Observability', 'Rollback', 'Out of scope'];
const OBSERVABILITY_PARTS = ['Logs', 'Metrics or signals', 'How to check it', 'Failure signal'];
const ROLLBACK_PARTS = ['Method', 'Steps', 'Data impact', 'Who decides', 'Verify after rollback'];

function fail(msg) {
  console.error(msg);
  process.exit(2);
}

// ---- args ----
const args = process.argv.slice(2);
const approve = args.includes('--approve');
const byIdx = args.indexOf('--by');
const by = byIdx >= 0 ? args[byIdx + 1] : undefined;
const file = args.find((a, i) => !a.startsWith('--') && (byIdx < 0 || i !== byIdx + 1));

if (!file) fail('Usage: node scripts/check-spec.mjs specs/<name>.md [--approve --by "Full Name"]');
if (approve && (!by || by.startsWith('--') || !by.trim())) fail('--approve needs --by "Full Name" (the person approving).');

const path = resolve(file);
if (!existsSync(path)) fail(`File not found: ${file}`);
if (basename(path).startsWith('_')) fail('Files starting with "_" are templates and are not checked.');
if (basename(dirname(path)) !== 'specs') fail('The spec must be directly inside the specs/ folder.');
if (!path.endsWith('.md')) fail('A spec must be a .md file.');

const text = readFileSync(path, 'utf8');
const errors = [];
const err = (m) => errors.push(m);

// ---- split frontmatter / body ----
const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
if (!fm) fail('No frontmatter found (file must start with a --- block).');
const [, fmText, body] = fm;

// ---- frontmatter ----
function stripComment(v) {
  v = v.trim();
  const q = v.match(/^(["'])(.*?)\1/);
  if (q) return q[2];
  return v.replace(/\s+#.*$/, '').trim();
}
const meta = {};
const lists = {};
let listKey = null;
for (const line of fmText.split(/\r?\n/)) {
  if (/^\s*#/.test(line) || !line.trim()) continue;
  const item = line.match(/^\s+-\s*(.*)$/);
  if (item && listKey) {
    lists[listKey].push(stripComment(item[1]));
    continue;
  }
  const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
  if (kv) {
    const [, k, v] = kv;
    if (v.trim() === '' || v.trim().startsWith('#')) {
      listKey = k;
      lists[k] = [];
      meta[k] = '';
    } else {
      listKey = null;
      meta[k] = stripComment(v);
    }
  }
}

if (!meta.title) err('Frontmatter: `title` is empty.');
if (!meta.target) err('Frontmatter: `target` is empty.');
if (!(lists.allowed_paths || []).some(Boolean)) err('Frontmatter: `allowed_paths` needs at least one path.');
if (!ROLLBACKS.includes(meta.rollback)) err(`Frontmatter: \`rollback\` must be one of ${ROLLBACKS.join(', ')}.`);

// ---- sections ----
const sections = {};
{
  let cur = null;
  for (const line of body.split(/\r?\n/)) {
    const h = line.match(/^#\s+(.+?)\s*$/);
    if (h) {
      cur = h[1];
      sections[cur] = [];
    } else if (cur) sections[cur].push(line);
  }
}

const PLACEHOLDER = /<[^<>\n]+>/; // e.g. <situation>, <observable result>
const hasPlaceholder = (s) => PLACEHOLDER.test(s);

// Split a section's lines into top-level `- **Label:** text` bullets.
function labelled(lines, indent = '') {
  const re = new RegExp(`^${indent}-\\s+\\*\\*(.+?):\\*\\*\\s*(.*)$`);
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(re);
    if (m) {
      cur = { label: m[1], text: m[2], rest: [] };
      out.push(cur);
    } else if (cur) cur.rest.push(line);
  }
  return out;
}
const textOf = (b) => [b.text, ...b.rest].join('\n').trim();

for (const name of REQUIRED_SECTIONS) {
  if (!sections[name]) err(`Section "# ${name}" is missing.`);
}

const sectionText = (n) => (sections[n] || []).join('\n');

// Summary
if (sections.Summary) {
  const t = sectionText('Summary').trim();
  if (!t) err('Summary is empty.');
  else if (/One or two sentences/i.test(t)) err('Summary still contains the template instructions.');
}

// Acceptance criteria
const acIds = [];
if (sections['Acceptance criteria']) {
  const items = labelled(sections['Acceptance criteria']).filter((b) => /^AC\d+$/.test(b.label));
  if (!items.length) err('Acceptance criteria: no criteria like "- **AC1:** When ..., then ...".');
  for (const b of items) {
    acIds.push(b.label);
    const t = textOf(b);
    if (!t) err(`${b.label}: criterion text is empty.`);
    else if (hasPlaceholder(t)) err(`${b.label}: still contains a <placeholder>.`);
  }
  if (new Set(acIds).size !== acIds.length) err('Acceptance criteria: duplicate criterion IDs.');
}

// Evidence: every AC needs Proof, Expected result, Type
if (sections.Evidence) {
  const items = labelled(sections.Evidence).filter((b) => /^AC\d+$/.test(b.label));
  const byId = Object.fromEntries(items.map((b) => [b.label, b]));
  for (const id of acIds) {
    const b = byId[id];
    if (!b) {
      err(`Evidence: no entry for ${id}.`);
      continue;
    }
    const parts = labelled(b.rest, '\\s+');
    const get = (l) => parts.find((p) => p.label === l);
    for (const l of ['Proof', 'Expected result', 'Type']) {
      const p = get(l);
      const t = p ? textOf(p) : '';
      if (!t) err(`Evidence ${id}: "${l}" is empty.`);
      else if (hasPlaceholder(t)) err(`Evidence ${id}: "${l}" still contains a <placeholder>.`);
    }
    const type = get('Type') && get('Type').text.replace(/`/g, '').trim();
    if (type && !EVIDENCE_TYPES.includes(type)) {
      err(`Evidence ${id}: Type must be one of ${EVIDENCE_TYPES.join(', ')} (got "${type}").`);
    }
  }
  for (const b of items) if (!acIds.includes(b.label)) err(`Evidence: ${b.label} has no matching acceptance criterion.`);
}

// Observability and Rollback: each part filled, or "none" with a reason
function checkParts(sectionName, parts) {
  if (!sections[sectionName]) return;
  const items = labelled(sections[sectionName]);
  for (const part of parts) {
    const b = items.find((i) => i.label === part);
    const t = b ? textOf(b) : '';
    if (!b) err(`${sectionName}: "${part}" is missing.`);
    else if (!t) err(`${sectionName}: "${part}" is empty.`);
    else if (/^none\.?$/i.test(t)) err(`${sectionName}: "${part}" says "none" without a reason.`);
  }
}
checkParts('Observability', OBSERVABILITY_PARTS);
checkParts('Rollback', ROLLBACK_PARTS);

// Rollback method should match the frontmatter
if (sections.Rollback && ROLLBACKS.includes(meta.rollback)) {
  const m = labelled(sections.Rollback).find((i) => i.label === 'Method');
  if (m && !textOf(m).toLowerCase().includes(meta.rollback)) {
    err(`Rollback: "Method" should mention \`${meta.rollback}\` to match the frontmatter.`);
  }
}

// Out of scope: at least one real bullet
if (sections['Out of scope']) {
  const bullets = sections['Out of scope'].filter((l) => /^\s*-\s*\S/.test(l));
  if (!bullets.length) err('Out of scope: add at least one item (or "- none: <reason>").');
}

// Notes is optional.

// ---- report ----
if (errors.length) {
  console.error(`✗ ${file} is not complete (${errors.length} problem${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`✓ ${file}: all sections are filled out.`);

if (!approve) {
  console.log(`  Status is "${meta.status}". To mark it approved:`);
  console.log(`  node scripts/check-spec.mjs ${file} --approve --by "Your Name"`);
  process.exit(0);
}

// ---- mark approved ----
const quoted = JSON.stringify(by.trim());
let out = text.replace(/^(status:\s*)\S+/m, '$1approved').replace(/^(approved_by:\s*)(?:"[^"]*"|'[^']*'|[^#\s]*)/m, `$1${quoted}`);
if (!/^status:\s*approved/m.test(out) || !/^approved_by:\s*\S/m.test(out)) fail('Could not find status/approved_by lines to update.');
if (out === text) console.log('  Already approved with the same details; nothing changed.');
else {
  writeFileSync(path, out);
  console.log(`  Marked approved by ${by.trim()}: status: approved, approved_by: ${quoted}.`);
}
