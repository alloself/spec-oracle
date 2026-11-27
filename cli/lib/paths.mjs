import path from 'node:path';
import fs from 'node:fs';

export function toPosix(p) {
  return String(p).replace(/\\/g, '/');
}

/** Absolute path → project-relative posix path. Returns null when outside the root. */
export function relToRoot(root, p) {
  if (p === undefined || p === null || p === '') return '';
  let s = String(p);
  // Git Bash style /c/Users/... → C:/Users/...
  if (process.platform === 'win32' && /^\/[a-zA-Z]\//.test(s)) s = `${s[1]}:${s.slice(2)}`;
  const abs = path.isAbsolute(s) ? s : path.resolve(root, s);
  const rel = toPosix(path.relative(root, abs));
  if (rel === '') return '';
  if (rel === '..' || rel.startsWith('../') || path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return null;
  return rel;
}

const reCache = new Map();

/** Convert a glob (gitignore-like) to a RegExp over project-relative posix paths. */
export function globToRegExp(glob) {
  if (reCache.has(glob)) return reCache.get(glob);
  let g = toPosix(glob.trim());
  if (g.startsWith('./')) g = g.slice(2);
  if (g.startsWith('/')) g = g.slice(1);
  if (g.endsWith('/')) g += '**';
  // A pattern without a slash matches at any depth (like .gitignore).
  if (!g.includes('/')) g = `**/${g}`;
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const prevSlash = i === 0 || g[i - 1] === '/';
        const nextSlash = g[i + 2] === '/';
        if (prevSlash && nextSlash) { re += '(?:.*/)?'; i += 2; continue; }
        if (prevSlash && i + 2 === g.length) {
          // "dir/**" also matches "dir" itself
          if (re.endsWith('/')) re = `${re.slice(0, -1)}(?:/.*)?`; else re += '.*';
          i += 1; continue;
        }
        re += '.*'; i += 1; continue;
      }
      re += '[^/]*';
    } else if (c === '?') {
      re += '[^/]';
    } else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end === -1) { re += '\\{'; continue; }
      const parts = g.slice(i + 1, end).split(',').map(escapeRe);
      re += `(?:${parts.join('|')})`;
      i = end;
    } else {
      re += escapeRe(c);
    }
  }
  const out = new RegExp(`^${re}$`, process.platform === 'win32' ? 'i' : '');
  reCache.set(glob, out);
  return out;
}

function escapeRe(s) {
  return s.replace(/[.+^$()|[\]\\]/g, '\\$&');
}

/** Gitignore-like: patterns apply in order, a leading "!" re-excludes; last match wins. */
export function matchAny(globs, rel) {
  if (!globs || rel === null || rel === undefined) return false;
  let hit = false;
  for (const g of globs) {
    if (g.startsWith('!')) { if (hit && globToRegExp(g.slice(1)).test(rel)) hit = false; }
    else if (!hit && globToRegExp(g).test(rel)) hit = true;
  }
  return hit;
}

/** Root-relative path → path relative to a sub-directory (posix). */
export function relToDir(dir, rel) {
  if (!dir || dir === '.') return rel;
  const d = toPosix(dir).replace(/\/+$/, '');
  return rel.startsWith(`${d}/`) ? rel.slice(d.length + 1) : path.posix.relative(d, rel);
}

/** Path relative to a sub-directory → root-relative (posix). */
export function dirToRoot(dir, p) {
  if (!dir || dir === '.') return toPosix(p);
  return path.posix.normalize(`${toPosix(dir).replace(/\/+$/, '')}/${toPosix(p)}`);
}

const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', '.venv', 'venv', '__pycache__', '.spec-oracle', 'dist', 'build', '.next', '.nuxt', 'coverage', '.stryker-tmp', 'mutants']);

/** Walk the project and return relative posix paths (fallback when git is unavailable). */
export function walk(root, { maxFiles = 200000 } = {}) {
  const out = [];
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) stack.push(r); }
      else if (e.isFile()) { out.push(r); if (out.length >= maxFiles) return out; }
    }
  }
  return out;
}
