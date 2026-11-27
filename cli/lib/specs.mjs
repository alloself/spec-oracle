import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from './git.mjs';
import { matchAny } from './paths.mjs';

/** Which spec system does this project use? */
export function detectSpecKind(root, cfg) {
  if (cfg?.specSource?.kind && cfg.specSource.kind !== 'auto') return cfg.specSource.kind;
  if (fs.existsSync(path.join(root, '.specify'))) return 'spec-kit';
  if (fs.existsSync(path.join(root, '.archcore'))) return 'archcore';
  return 'none';
}

/** spec-kit: `- **FR-003**: ...` in specs/NNN-slug/spec.md, namespaced by Spec Key. */
export function parseSpecKit(rel, text) {
  const dir = rel.split('/').slice(-2, -1)[0] || '';
  const keyLine = /^\s*\*\*Spec Key\*\*:\s*([A-Z][A-Z0-9]*)/m.exec(text);
  const num = /^(\d+)-/.exec(dir);
  const key = keyLine ? keyLine[1] : num ? `S${num[1].padStart(3, '0')}` : 'SPEC';
  const lines = text.split(/\r?\n/);
  const examples = new Set();
  let inExamples = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^##\s+Examples\b/i.test(l)) { inExamples = true; continue; }
    if (/^##\s/.test(l) && !/^##\s+Examples\b/i.test(l)) inExamples = false;
    const h = inExamples && /^###\s+((?:[A-Z][A-Z0-9]*-)*FR-\d{3})\b/.exec(l);
    if (h && hasTableAfter(lines, i)) examples.add(h[1].includes(`${key}-`) ? h[1] : `${key}-${h[1].replace(/^.*?(FR-\d{3})$/, '$1')}`);
  }
  const out = [];
  lines.forEach((l, i) => {
    const m = /^\s*[-*]\s*\*\*(FR-\d{3})\*\*:?\s*(.*)$/.exec(l);
    if (m) {
      const id = `${key}-${m[1]}`;
      out.push({ id, text: m[2].trim(), file: rel, line: i + 1, hasExamples: examples.has(id), clarify: /NEEDS CLARIFICATION/i.test(m[2]) });
    }
  });
  return out;
}

function hasTableAfter(lines, i) {
  for (let k = i + 1; k < Math.min(lines.length, i + 12); k++) {
    if (/^\s*\|.*\|\s*$/.test(lines[k])) return true;
    if (/^#{1,3}\s/.test(lines[k])) return false;
  }
  return false;
}

/** Tagged clauses: `1. [CART-003] WHEN ...` or headings with [ID]. Used for Archcore specs and any tagged Markdown. */
export function parseTagged(rel, text, pattern) {
  const out = [];
  const def = new RegExp(`^\\s*(?:\\d+[.)]|[-*])?\\s*\\[(${pattern})\\]\\s*(.*)$`);
  const head = new RegExp(`^#{1,6}\\s.*?\\[(${pattern})\\]\\s*(.*)$`);
  text.split(/\r?\n/).forEach((l, i) => {
    const m = def.exec(l) || head.exec(l);
    if (m) out.push({ id: m[1], text: m[2].trim(), file: rel, line: i + 1, hasExamples: false, clarify: /NEEDS CLARIFICATION|\?\?\?/i.test(m[2]) });
  });
  return out;
}

/** IDs that have an example table in scenario/example documents. */
export function exampleIds(text, pattern) {
  const ids = new Set();
  const lines = text.split(/\r?\n/);
  const idRe = new RegExp(`(?<![A-Za-z0-9])(${pattern})(?![A-Za-z0-9])`, 'g');
  lines.forEach((l, i) => {
    if (/^#{1,6}\s/.test(l) && hasTableAfter(lines, i)) for (const m of l.matchAll(idRe)) ids.add(m[1]);
    const row = /^\s*\|\s*([^|]+?)\s*\|/.exec(l);
    if (row) for (const m of row[1].matchAll(idRe)) ids.add(m[1]);
  });
  return ids;
}

/** Load all criteria for the project. */
export function loadCriteria(cfg) {
  const root = cfg.root;
  const kind = detectSpecKind(root, cfg);
  const files = listFiles(root);
  const pattern = cfg.ids.pattern;
  const criteria = [];
  const examples = new Set();
  const extra = cfg.specSource.globs || [];
  for (const f of files) {
    const isKit = (kind === 'spec-kit' && /^specs\/[^/]+\/spec\.md$/.test(f));
    const isArchSpec = /^\.archcore\/.*\.spec\.md$/.test(f);
    const isArchExample = /^\.archcore\/.*\.scenario\.md$/.test(f);
    const isExtra = matchAny(extra, f);
    if (!isKit && !isArchSpec && !isArchExample && !isExtra) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    if (isKit) criteria.push(...parseSpecKit(f, text));
    if (isArchSpec || isExtra) criteria.push(...parseTagged(f, text, pattern));
    for (const id of exampleIds(text, pattern)) examples.add(id);
  }
  // de-duplicate by ID (first definition wins), mark examples
  const seen = new Map();
  const dupes = [];
  for (const c of criteria) {
    if (seen.has(c.id)) { dupes.push(c); continue; }
    if (examples.has(c.id)) c.hasExamples = true;
    seen.set(c.id, c);
  }
  return { kind, criteria: [...seen.values()], duplicates: dupes };
}
