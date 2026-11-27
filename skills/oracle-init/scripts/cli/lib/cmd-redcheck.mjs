import fs from 'node:fs';
import path from 'node:path';
import { suiteByName } from './config.mjs';
import { readJunit, classifyCase, safeReason } from './junit.mjs';
import { mentions, parseIdList } from './ids.mjs';
import { testFiles } from './tests.mjs';
import { matchAny, toPosix, relToDir } from './paths.mjs';
import { fill, run, tail } from './exec.mjs';
import { print, writeArtifact, parseList, OK, FAIL, red, yellow, dim } from './out.mjs';

export function junitPathFor(cfg, suite) {
  return toPosix(suite.junit || `${cfg.outDir}/${suite.name}.xml`);
}

export function fillEnv(env = {}, vars) {
  return Object.fromEntries(Object.entries(env).map(([k, v]) => [k, fill(String(v), vars)]));
}

/** Run a suite on files and return parsed JUnit cases (or throw with the runner's tail). */
export function runSuite(cfg, suite, files, { all = false } = {}) {
  const junitRel = junitPathFor(cfg, suite);
  const junitAbs = path.join(cfg.root, junitRel);
  fs.mkdirSync(path.dirname(junitAbs), { recursive: true });
  fs.rmSync(junitAbs, { force: true });
  const junitPosix = toPosix(junitAbs);
  const dir = suite.dir || '.';
  const rel = files.map((f) => relToDir(dir, f));
  const template = all ? (suite.runAll || suite.run) : suite.run;
  const cmd = fill(template, { files: rel, junit: [junitPosix], base: cfg.base });
  const r = run(cmd, { cwd: path.join(cfg.root, dir), env: fillEnv(suite.env, { files: rel, junit: junitPosix, base: cfg.base }) });
  if (!fs.existsSync(junitAbs)) {
    const err = new Error(`Runner produced no JUnit report at ${junitRel}.\nCommand: ${cmd}\n${tail(r.stderr || r.stdout, 30)}`);
    err.runner = r;
    throw err;
  }
  return { cases: readJunit(junitAbs), status: r.status, cmd };
}

export function filesForIds(cfg, suite, ids) {
  let files = testFiles(cfg);
  if (suite?.tests?.length) files = files.filter((f) => matchAny(suite.tests, f));
  if (!ids.length) return files;
  return files.filter((f) => {
    let text = '';
    try { text = fs.readFileSync(path.join(cfg.root, f), 'utf8'); } catch { return false; }
    return ids.some((id) => mentions(text, id));
  });
}

export function cmdRedCheck(cfg, args) {
  const ids = parseIdList(args.ids);
  const expect = args.expect || 'red';
  if (!['red', 'green'].includes(expect)) throw new Error('--expect must be red or green');
  const suite = args.suite ? suiteByName(cfg, args.suite) : cfg.suites.length === 1 ? cfg.suites[0] : null;
  if (!suite && !args.junit) throw new Error('Pass --suite <name> (or --junit <report>).');
  const accept = args.accept || suite?.redAccept || 'assertion';

  let cases;
  let files = parseList(args.files);
  if (args.junit) {
    cases = readJunit(path.resolve(cfg.root, args.junit));
  } else {
    if (!files.length) files = filesForIds(cfg, suite, ids);
    if (!files.length) {
      print(`${FAIL} red-check: no test files mention ${ids.join(', ') || 'any criterion'} in suite "${suite.name}".`);
      writeArtifact(cfg, 'red-check.json', { ok: false, expect, ids, uncovered: ids, results: [] });
      return 1;
    }
    try { ({ cases } = runSuite(cfg, suite, files)); } catch (e) { print(`${FAIL} red-check: ${e.message}`); return 1; }
  }

  const opts = { accept, assertionPatterns: cfg.redCheck.assertionPatterns, errorPatterns: cfg.redCheck.errorPatterns };
  const scoped = ids.length ? cases.filter((c) => ids.some((id) => mentions(c.name, id) || mentions(c.classname, id))) : cases;
  const results = [];
  const violations = [];
  const uncovered = ids.filter((id) => !scoped.some((c) => mentions(c.name, id) || mentions(c.classname, id)));
  for (const id of uncovered) violations.push({ id, kind: 'uncovered', advice: 'No test names this criterion ID.' });

  // File/suite-level failures (collection, import, link errors) break everything in scope. Runners report them as
  // a case without classname (pytest) or a case named after the file (vitest, node:test).
  const fileLevel = (x) => (x.status === 'error' || x.status === 'failure') && !scoped.includes(x)
    && (!x.classname || /\.(?:[cm]?[jt]sx?|vue|svelte|py|php|go|rb)$/.test(x.name));
  for (const c of cases.filter(fileLevel)) {
    violations.push({ id: '-', kind: 'suite-error', test: c.name, reason: safeReason(c), advice: 'The test file fails to load (import/syntax/collection error).' });
  }

  for (const c of scoped) {
    const cls = classifyCase(c, opts);
    const idList = ids.filter((id) => mentions(c.name, id) || mentions(c.classname, id));
    const r = { test: c.name, file: c.file || c.classname, ids: idList, status: c.status, verdict: cls, reason: cls === 'passed' || cls === 'skipped' ? cls : safeReason(c) };
    results.push(r);
    if (expect === 'red') {
      if (cls === 'passed') violations.push({ ...r, kind: 'vacuous', advice: 'Passes before the behavior exists: the assertion cannot detect its absence. Assert the exact spec value.' });
      else if (cls === 'error') violations.push({ ...r, kind: 'wrong-reason', advice: 'Fails for a non-assertion reason (import, type, setup, exception). Fix the test so it reaches its assertion; the stub returns wrong values, it does not throw.' });
      else if (cls === 'skipped') violations.push({ ...r, kind: 'skipped', advice: 'Skipped tests cannot be red. Remove the skip.' });
    } else {
      if (cls === 'assertion') violations.push({ ...r, kind: 'possible-bug', advice: 'Current code disagrees with the confirmed spec. Do not change the test; ask the human whether this is a bug.' });
      else if (cls === 'error') violations.push({ ...r, kind: 'broken', advice: 'Test cannot run (non-assertion failure).' });
      else if (cls === 'skipped') violations.push({ ...r, kind: 'skipped', advice: 'Remove the skip.' });
    }
  }

  const ok = violations.length === 0 && scoped.length > 0;
  const artifact = writeArtifact(cfg, 'red-check.json', { ok, expect, accept, ids, uncovered, results, violations });
  print(`${ok ? OK : FAIL} red-check (expect ${expect}, accept ${accept}): ${scoped.length} test(s) in scope, ${violations.length} violation(s)`);
  for (const r of results) {
    const good = expect === 'red' ? r.verdict === 'assertion' : r.verdict === 'passed';
    print(`  ${good ? '✓' : red('✗')} ${r.ids.join(',') || '-'}  ${r.verdict}${r.reason && r.reason !== r.verdict ? ` (${r.reason})` : ''}  ${dim(r.test)}`);
  }
  for (const v of violations.filter((x) => x.kind === 'uncovered' || x.kind === 'suite-error')) {
    print(`  ${red('✗')} ${v.id}  ${v.kind}${v.test ? `  ${dim(v.test)}` : ''}`);
  }
  if (violations.length) {
    print('', yellow('What to tell the test author (no values, no code):'));
    const seen = new Set();
    for (const v of violations) {
      const line = `- ${v.kind}${v.id && v.id !== '-' ? ` ${v.id}` : ''}${v.test ? ` "${v.test}"` : ''}: ${v.advice}`;
      if (!seen.has(line)) { seen.add(line); print(line); }
    }
  }
  print(dim(`details: ${artifact}`));
  return ok ? 0 : 1;
}
