import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { walk, toPosix } from './paths.mjs';

export function git(root, args, { allowFail = false } = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) { if (allowFail) return null; throw r.error; }
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed: ${r.stderr.trim()}`);
  }
  return r.stdout;
}

/** Path of the project root inside the git work tree ("" at the top, else "apps/shop/"). */
export function repoPrefix(root) {
  return toPosix(git(root, ['rev-parse', '--show-prefix'], { allowFail: true })?.trim() || '');
}

export function isRepo(root) {
  return git(root, ['rev-parse', '--is-inside-work-tree'], { allowFail: true })?.trim() === 'true';
}

/** All project files (tracked + untracked, not ignored), project-relative posix. */
export function listFiles(root) {
  if (isRepo(root)) {
    const out = git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { allowFail: true });
    if (out !== null) {
      return [...new Set(out.split('\0').filter(Boolean).map(toPosix))].filter((f) => fs.existsSync(path.join(root, f)));
    }
  }
  return walk(root);
}

/** Resolve the comparison point: merge-base(base, HEAD) → base → HEAD → null (no commits). */
export function resolveBase(root, base) {
  const verify = (ref) => git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFail: true })?.trim() || null;
  const b = base && verify(base);
  if (b) {
    const mb = git(root, ['merge-base', b, 'HEAD'], { allowFail: true })?.trim();
    return mb || b;
  }
  return verify('HEAD');
}

/** Files changed vs base in the working tree (committed + staged + unstaged + untracked). */
export function changedFiles(root, base, { staged = false } = {}) {
  if (!isRepo(root)) return [];
  if (staged) {
    return (git(root, ['diff', '--cached', '--relative', '--name-only', '--diff-filter=ACMR', '-z']) || '').split('\0').filter(Boolean).map(toPosix);
  }
  const ref = resolveBase(root, base);
  const tracked = ref ? (git(root, ['diff', '--relative', '--name-only', '--diff-filter=ACMR', '-z', ref]) || '').split('\0') : [];
  const untracked = (git(root, ['ls-files', '--others', '--exclude-standard', '-z']) || '').split('\0');
  const all = ref ? [...tracked, ...untracked] : listFiles(root);
  return [...new Set(all.filter(Boolean).map(toPosix))].filter((f) => fs.existsSync(path.join(root, f)));
}

/** Parse `git diff -U0` output → { file: [[start, end], ...] } of added/changed lines in the new version. */
export function parseUnifiedZero(diff) {
  const out = {};
  let file = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const p = line.slice(4).trim();
      file = p === '/dev/null' ? null : toPosix(p.replace(/^b\//, ''));
      if (file && !out[file]) out[file] = [];
    } else if (file && line.startsWith('@@')) {
      const m = /@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!m) continue;
      const start = Number(m[1]);
      const count = m[2] === undefined ? 1 : Number(m[2]);
      if (count > 0) out[file].push([start, start + count - 1]);
    }
  }
  for (const f of Object.keys(out)) if (!out[f].length) delete out[f];
  return out;
}

/** Changed line ranges for the given files vs base (untracked files count as fully changed). */
export function changedLines(root, base, files) {
  const ranges = {};
  if (!files.length) return ranges;
  const ref = resolveBase(root, base);
  const untracked = new Set((git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { allowFail: true }) || '').split('\0').filter(Boolean).map(toPosix));
  const tracked = files.filter((f) => !untracked.has(f));
  if (ref && tracked.length) {
    const diff = git(root, ['diff', '--relative', '-U0', '--no-color', '--no-ext-diff', ref, '--', ...tracked], { allowFail: true }) || '';
    Object.assign(ranges, parseUnifiedZero(diff));
  }
  for (const f of files) {
    if (untracked.has(f) || (!ref && !ranges[f])) {
      const n = fs.readFileSync(path.join(root, f), 'utf8').split('\n').length;
      ranges[f] = [[1, n]];
    }
  }
  return ranges;
}

export function formatRanges(ranges, style = 'stryker') {
  const parts = [];
  for (const [f, rs] of Object.entries(ranges)) {
    if (style === 'files') { parts.push(f); continue; }
    for (const [a, b] of rs) parts.push(`${f}:${a}-${b}`);
  }
  return parts;
}

export function inRanges(ranges, file, line) {
  const rs = ranges[toPosix(file)];
  return !!rs && rs.some(([a, b]) => line >= a && line <= b);
}
