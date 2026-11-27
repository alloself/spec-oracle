import fs from 'node:fs';
import path from 'node:path';
import { changedFiles, changedLines, formatRanges, inRanges } from './git.mjs';
import { classify } from './config.mjs';
import { matchAny, toPosix, relToDir, dirToRoot } from './paths.mjs';
import { fill, run, tail } from './exec.mjs';
import { print, writeArtifact, OK, FAIL, red, yellow, dim } from './out.mjs';

const SOURCE_RE = /\.(?:[cm]?[jt]sx?|vue|svelte|php|py|go|rb|java|kt|cs|rs)$/;

export function changedSources(cfg, base) {
  const m = cfg.mutation || {};
  const include = m.include?.length ? m.include : cfg.paths.implementation;
  return changedFiles(cfg.root, base).filter((f) => {
    if (!SOURCE_RE.test(f)) return false;
    const c = classify(cfg, f);
    if (c.test || c.testSupport || c.pageObject || c.spec || c.hidden || c.thirdParty) return false;
    if (/\.d\.ts$/.test(f)) return false;
    return matchAny(include, f) && !matchAny(m.exclude || [], f);
  });
}

/** Parse a mutation report → { score, coveredScore, counts, survivors: [{file,line,mutator,replacement}] }. */
export function parseReport(format, text, ranges, root = process.cwd(), dir = '.') {
  const filterRange = (file, line) => !ranges || inRanges(ranges, file, line);
  const norm = (file) => (path.isAbsolute(file) ? toPosix(path.relative(root, file)) : dirToRoot(dir, file));
  if (format === 'stryker') {
    const j = JSON.parse(text);
    const counts = {};
    const survivors = [];
    for (const [file, data] of Object.entries(j.files || {})) {
      const f = norm(file);
      for (const mu of data.mutants || []) {
        const line = mu.location?.start?.line ?? 0;
        if (!filterRange(f, line)) continue;
        counts[mu.status] = (counts[mu.status] || 0) + 1;
        if (mu.status === 'Survived' || mu.status === 'NoCoverage') survivors.push({ file: f, line, mutator: mu.mutatorName, replacement: mu.replacement ?? '', status: mu.status });
      }
    }
    const killed = (counts.Killed || 0) + (counts.Timeout || 0);
    const valid = killed + (counts.Survived || 0) + (counts.NoCoverage || 0);
    const covered = killed + (counts.Survived || 0);
    return { score: valid ? (100 * killed) / valid : null, coveredScore: covered ? (100 * killed) / covered : null, counts, survivors };
  }
  if (format === 'infection') {
    const j = JSON.parse(text);
    const s = j.stats || {};
    const pick = (arr, status) => (arr || []).map((e) => ({ file: norm(e.mutator?.originalFilePath || ''), line: e.mutator?.originalStartLine ?? 0, mutator: e.mutator?.mutatorName || '', replacement: (e.diff || '').slice(0, 400), status }));
    const survivors = [...pick(j.escaped, 'Survived'), ...pick(j.uncovered, 'NoCoverage')];
    return { score: s.msi ?? null, coveredScore: s.coveredCodeMsi ?? null, counts: { Killed: s.killedCount, Survived: s.escapedCount, NoCoverage: s.notCoveredCount, Timeout: s.timeOutCount }, survivors };
  }
  if (format === 'mutmut') {
    const j = JSON.parse(text);
    const killed = (j.killed || 0) + (j.timeout || 0);
    const valid = killed + (j.survived || 0) + (j.no_tests || 0);
    const covered = killed + (j.survived || 0);
    return { score: valid ? (100 * killed) / valid : null, coveredScore: covered ? (100 * killed) / covered : null, counts: j, survivors: [] };
  }
  throw new Error(`Unknown mutation report format "${format}" (use stryker, infection, mutmut or exit-code)`);
}

export function cmdMutate(cfg, args) {
  const m = cfg.mutation;
  if (!m?.command) { print(`${FAIL} mutate: no mutation.command in .spec-oracle/config.json`); return 1; }
  const base = args.base || cfg.base;
  const files = args.files ? String(args.files).split(',') : changedSources(cfg, base);
  if (!files.length) { print(`${OK} mutate: no changed production code vs ${base}; gate skipped.`); writeArtifact(cfg, 'survivors.json', { skipped: true, files: [], survivors: [] }); return 0; }
  // --whole (audits): mutate entire files and count every mutant in them.
  const ranges = args.whole ? null : changedLines(cfg.root, base, files);
  const lineSpecs = args.whole ? files : formatRanges(ranges, 'stryker');
  const dir = m.dir || '.';
  const rel = files.map((f) => relToDir(dir, f));
  const relLines = lineSpecs.map((x) => relToDir(dir, x));
  const threshold0 = Number(args.threshold ?? m.threshold ?? 80);
  const vars = { changedFiles: rel, changedFilesComma: rel, changedLines: relLines.join(','), base, threshold: String(threshold0), survivalMax: String(100 - threshold0) };
  const cmd = fill(m.command, vars);
  const r = run(cmd, { cwd: path.join(cfg.root, dir), echo: !args.quiet, env: Object.fromEntries(Object.entries(m.env || {}).map(([k, v]) => [k, fill(String(v), vars)])) });
  const threshold = threshold0;
  const fmt = m.report?.format || 'exit-code';
  let result;
  if (fmt === 'exit-code') {
    result = { score: null, coveredScore: null, counts: {}, survivors: [], exit: r.status };
  } else {
    const rp = path.join(cfg.root, fill(m.report.path, vars));
    if (!fs.existsSync(rp)) { print(`${FAIL} mutate: report not found at ${m.report.path}`, tail(r.stderr || r.stdout, 30)); return 1; }
    result = parseReport(fmt, fs.readFileSync(rp, 'utf8'), m.report.scopeToChangedLines === false || args.whole ? null : ranges, cfg.root, dir);
  }
  const metric = m.metric === 'coveredScore' ? (result.coveredScore ?? result.score) : (result.score ?? result.coveredScore);
  const passed = fmt === 'exit-code' ? r.status === 0 : metric !== null ? metric >= threshold : r.status === 0;
  const artifact = writeArtifact(cfg, 'survivors.json', { threshold, metric: m.metric || 'score', ...result, files, ranges, cmd });
  const pct = (x) => (x === null || x === undefined ? 'n/a' : `${x.toFixed(1)}%`);
  print(`${passed ? OK : FAIL} mutate: ${files.length} changed file(s); score ${pct(result.score)}, covered ${pct(result.coveredScore)}; threshold ${threshold}%${fmt === 'exit-code' ? ` (tool exit ${r.status})` : ''}`);
  if (result.survivors.length) {
    print(yellow(`  ${result.survivors.length} surviving mutant(s). Give ${artifact} to the test-auditor; it translates each into a behavioral gap.`));
    print(red('  Never pass survivors (they contain code) to the test author.'));
  }
  if (!passed && r.status !== 0 && fmt === 'exit-code') print(dim(tail(r.stdout + r.stderr, 30)));
  return passed ? 0 : 1;
}

export function cmdChanged(cfg, args) {
  const base = args.base || cfg.base;
  const files = args.sources ? changedSources(cfg, base) : changedFiles(cfg.root, base);
  if (args.format === 'files' || !args.format) { print(...files); return 0; }
  const ranges = changedLines(cfg.root, base, files);
  if (args.format === 'json') { print(JSON.stringify(ranges, null, 2)); return 0; }
  print(formatRanges(ranges, 'stryker').join(args.format === 'stryker' ? ',' : '\n'));
  return 0;
}
