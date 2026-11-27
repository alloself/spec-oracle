import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from './git.mjs';
import { isLockedTest, classify } from './config.mjs';

export function langOf(file) {
  if (/\.(?:[cm]?[jt]sx?|vue|svelte)$/.test(file)) return 'js';
  if (/\.php$/.test(file)) return 'php';
  if (/\.py$/.test(file)) return 'py';
  if (/\.go$/.test(file)) return 'go';
  return 'other';
}

const CODE_RE = /\.(?:[cm]?[jt]sx?|vue|svelte|php|py|go|rb|java|kt|cs|rs|ex|exs)$/;

/** Locked test files (tests minus page objects and test support). */
export function testFiles(cfg, files = listFiles(cfg.root)) {
  return files.filter((f) => CODE_RE.test(f) && isLockedTest(cfg, f));
}

export function pageObjectFiles(cfg, files = listFiles(cfg.root)) {
  return files.filter((f) => CODE_RE.test(f) && classify(cfg, f).pageObject);
}

const STARTS = {
  js: /^\s*(?:it|test)(?:\.(?:concurrent|skip|only|fails|todo|sequential|fixme|slow))*(?:\.(?:each|for)\s*\([\s\S]*?\))?\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/,
  jsGroup: /^\s*(?:describe|suite|context|test\.describe)(?:\.\w+)*\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/,
  php: /^\s*(?:(?:public|protected|private)\s+)?(?:static\s+)?function\s+(test\w*)\s*\(|^\s*(?:it|test)\s*\(\s*(['"])((?:\\.|(?!\2).)*)\2/,
  py: /^(\s*)(?:async\s+)?def\s+(test\w*)\s*\(/,
  go: /^func\s+(Test\w+)\s*\(/,
};

const EACH_START = /^\s*(?:it|test)(?:\.(?:concurrent|skip|only|fails|sequential))*\.(?:each|for)\s*(?:\(|`)/;
const EACH_TITLE = /^\s*[\])]*\s*[)`]\s*\(\s*(['"`])((?:\\.|(?!\1).)*)\1/;

/**
 * Split a test file into test blocks: [{ title, line, endLine, lines: [{n, text}] }].
 * Heuristic but language-aware; good enough for smells and traceability.
 */
export function testBlocks(file, text) {
  const lang = langOf(file);
  const lines = text.split(/\r?\n/);
  const starts = [];
  let group = '';
  let pendingTestDox = '';
  let pyDecor = { on: false, ids: [] };
  lines.forEach((l, i) => {
    if (lang === 'js') {
      const g = STARTS.jsGroup.exec(l);
      if (g) { group = g[2]; return; }
      if (/^\s*test\.(?:describe|beforeEach|afterEach|beforeAll|afterAll|use|step|extend|info)\b/.test(l)) return;
      const m = STARTS.js.exec(l);
      if (m) { starts.push({ title: group ? `${group} > ${m[2]}` : m[2], line: i }); return; }
      // Multi-line tables: it.each([ ...rows... ])('[ID] title', ...) or it.each`...`('title', ...)
      if (EACH_START.test(l)) {
        for (let j = i + 1; j < Math.min(lines.length, i + 300); j++) {
          const t = EACH_TITLE.exec(lines[j]);
          if (t) { starts.push({ title: group ? `${group} > ${t[2]}` : t[2], line: i }); break; }
          if (STARTS.js.test(lines[j]) || EACH_START.test(lines[j])) break;
        }
      }
    } else if (lang === 'php') {
      const dox = /#\[TestDox\(\s*(['"])(.*?)\1/.exec(l);
      if (dox) { pendingTestDox = dox[2]; return; }
      const m = STARTS.php.exec(l);
      if (m) {
        const isTestAttr = i > 0 && /#\[Test\]/.test(lines.slice(Math.max(0, i - 3), i).join(' '));
        const name = m[1] || m[3];
        if (m[1] && !m[1].startsWith('test') && !isTestAttr) return;
        starts.push({ title: pendingTestDox ? `${name} ${pendingTestDox}` : name, line: i });
        pendingTestDox = '';
      } else if (/^\s*(?:(?:public|protected|private)\s+)?function\s+\w+\s*\(/.test(l) && /#\[Test\]/.test(lines.slice(Math.max(0, i - 3), i).join(' '))) {
        starts.push({ title: /function\s+(\w+)/.exec(l)[1], line: i });
      }
    } else if (lang === 'py') {
      const m = STARTS.py.exec(l);
      if (m) {
        const ids = pyDecor.ids;
        starts.push({ title: ids.length ? `${m[2]}[${ids.join('|')}]` : m[2], line: i, indent: m[1].length });
        pyDecor = { on: false, ids: [] };
      } else if (/^\s*@/.test(l)) {
        pyDecor.on = true;
      } else if (/^\s*(?:async\s+)?def\s|^\s*class\s/.test(l)) {
        pyDecor = { on: false, ids: [] };
      }
      if (pyDecor.on) for (const pm of l.matchAll(/\bid\s*=\s*(['"])(.*?)\1/g)) pyDecor.ids.push(pm[2]);
    } else if (lang === 'go') {
      const m = STARTS.go.exec(l);
      if (m) starts.push({ title: m[1], line: i });
    }
  });
  return starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1].line - 1 : lines.length - 1;
    if (lang === 'py') {
      for (let j = s.line + 1; j <= end; j++) {
        const l = lines[j];
        if (l.trim() === '') continue;
        const ind = l.match(/^\s*/)[0].length;
        if (ind <= s.indent && !/^\s*[)\]}]/.test(l)) { end = j - 1; break; }
      }
    }
    while (end > s.line && lines[end].trim() === '') end--;
    const blockLines = [];
    for (let j = s.line; j <= end; j++) blockLines.push({ n: j + 1, text: lines[j] });
    return { title: s.title, line: s.line + 1, endLine: end + 1, lines: blockLines };
  });
}

/** All test titles in the project: [{ file, title, line }]. */
export function collectTests(cfg, files) {
  const out = [];
  for (const f of files ?? testFiles(cfg)) {
    let text;
    try { text = fs.readFileSync(path.join(cfg.root, f), 'utf8'); } catch { continue; }
    for (const b of testBlocks(f, text)) out.push({ file: f, title: b.title, line: b.line });
  }
  return out;
}
