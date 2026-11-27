#!/usr/bin/env node
// Generates skills/*/references/ from core/ and adapters/, vendors cli/ into oracle-init,
// and validates every SKILL.md. `--check` fails on drift instead of writing (use in CI).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

const ADAPTERS = ['vitest', 'playwright', 'phpunit-pest', 'pytest'];
const adapterRefs = ADAPTERS.map((a) => `adapters/${a}.md`);

/** Which source documents each skill carries. */
export const MAP = {
  'oracle-init': ['core/adapter-contract.md', 'core/levels.md', 'core/spec-sources.md', 'core/speed.md', ...adapterRefs, 'adapters/_template.md'],
  'oracle-spec': ['core/principles.md', 'core/spec-sources.md', 'core/oracles.md', 'core/traceability.md', 'core/levels.md'],
  'oracle-tests': ['core/principles.md', 'core/workflow.md', 'core/levels.md', 'core/oracles.md', 'core/assertions.md', 'core/doubles.md',
    'core/page-objects.md', 'core/smells.md', 'core/traceability.md', 'core/speed.md', 'core/adapter-contract.md', ...adapterRefs],
  'oracle-pom': ['core/page-objects.md', 'core/assertions.md', 'core/smells.md', 'core/traceability.md', 'adapters/playwright.md'],
  'oracle-audit': ['core/smells.md', 'core/assertions.md', 'core/oracles.md', 'core/doubles.md', 'core/traceability.md', 'core/workflow.md', ...adapterRefs],
};

export function refName(src) {
  const base = path.posix.basename(src);
  if (src.startsWith('adapters/')) return base === '_template.md' ? 'adapter-template.md' : `adapter-${base}`;
  return base;
}

/** Rewrite repo paths to the flat references/ layout. */
export function rewrite(text) {
  return text
    .replace(/`core\/([a-z0-9-]+\.md)`/g, '`$1`')
    .replace(/`adapters\/_template\.md`/g, '`adapter-template.md`')
    .replace(/`adapters\/([a-z0-9-]+\.md)`/g, '`adapter-$1`');
}

const header = (src) => `<!-- Generated from ${src} by scripts/sync.mjs. Edit the source, then run: node scripts/sync.mjs -->\n\n`;

function listDir(dir, rel = '') {
  const out = [];
  if (!fs.existsSync(path.join(dir, rel))) return out;
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listDir(dir, r));
    else out.push(r);
  }
  return out.sort();
}

/** Expected generated files: { absPath: contentBuffer }. */
function expected() {
  const files = new Map();
  for (const [skill, srcs] of Object.entries(MAP)) {
    for (const src of srcs) {
      const text = fs.readFileSync(path.join(ROOT, src), 'utf8');
      files.set(path.join(ROOT, 'skills', skill, 'references', refName(src)), Buffer.from(header(src) + rewrite(text)));
    }
  }
  for (const rel of listDir(path.join(ROOT, 'cli'))) {
    if (rel.startsWith('test/')) continue;
    files.set(path.join(ROOT, 'skills', 'oracle-init', 'scripts', 'cli', ...rel.split('/')), fs.readFileSync(path.join(ROOT, 'cli', ...rel.split('/'))));
  }
  return files;
}

/** Generated directories: anything in them not expected is stale. */
const GENERATED_DIRS = [...Object.keys(MAP).map((s) => path.join(ROOT, 'skills', s, 'references')), path.join(ROOT, 'skills', 'oracle-init', 'scripts', 'cli')];

export function validateSkill(dir) {
  const errors = [];
  const name = path.basename(dir);
  const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) return [`${name}: SKILL.md missing`];
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!fm) return [`${name}: no YAML frontmatter`];
  const fields = Object.fromEntries(fm[1].split('\n').filter((l) => /^[a-z][\w-]*:/.test(l)).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  const extra = Object.keys(fields).filter((k) => !['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'].includes(k));
  if (extra.length) errors.push(`${name}: unknown frontmatter keys ${extra.join(', ')}`);
  if (fields.name !== name) errors.push(`${name}: frontmatter name "${fields.name}" must equal the directory name`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name || '') || (fields.name || '').length > 64) errors.push(`${name}: invalid name`);
  const desc = fields.description || '';
  if (!desc) errors.push(`${name}: description missing`);
  if (desc.length > 1024) errors.push(`${name}: description is ${desc.length} chars (max 1024)`);
  if (/[<>]/.test(desc)) errors.push(`${name}: description must not contain < or >`);
  const lines = text.split('\n').length;
  if (lines > 500) errors.push(`${name}: SKILL.md has ${lines} lines (max 500)`);
  for (const m of text.matchAll(/`references\/([^`*<]+\.md)`/g)) { // placeholders like adapter-<name>.md are not links
    if (!(MAP[name] || []).map(refName).includes(m[1])) errors.push(`${name}: SKILL.md cites references/${m[1]}, which sync does not generate`);
  }
  return errors;
}

function main() {
  const want = expected();
  const drift = [];
  for (const [file, buf] of want) {
    const have = fs.existsSync(file) ? fs.readFileSync(file) : null;
    if (have && have.equals(buf)) continue;
    drift.push(`${have ? 'changed' : 'missing'}: ${path.relative(ROOT, file)}`);
    if (!CHECK) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); }
  }
  for (const dir of GENERATED_DIRS) {
    for (const rel of listDir(dir)) {
      const abs = path.join(dir, ...rel.split('/'));
      if (want.has(abs)) continue;
      drift.push(`stale: ${path.relative(ROOT, abs)}`);
      if (!CHECK) fs.rmSync(abs);
    }
  }
  const errors = fs.readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => validateSkill(path.join(ROOT, 'skills', e.name)));
  for (const e of errors) console.error(`✗ ${e}`);
  if (CHECK) {
    for (const d of drift) console.error(`✗ drift ${d}`);
    console.log(drift.length || errors.length ? 'FAIL sync --check' : `OK sync --check: ${want.size} generated files up to date, ${Object.keys(MAP).length} skills valid`);
    process.exitCode = drift.length || errors.length ? 1 : 0;
  } else {
    console.log(`${errors.length ? 'FAIL' : 'OK'} sync: ${drift.length} file(s) written or removed, ${want.size} generated`);
    process.exitCode = errors.length ? 1 : 0;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
