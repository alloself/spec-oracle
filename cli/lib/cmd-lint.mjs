import path from 'node:path';
import { changedFiles } from './git.mjs';
import { relToDir } from './paths.mjs';
import { testFiles, pageObjectFiles } from './tests.mjs';
import { scanFiles, SEVERITY_RANK } from './smells.mjs';
import { fill, run, tail } from './exec.mjs';
import { print, writeArtifact, parseList, OK, FAIL, red, yellow, dim } from './out.mjs';

export function selectTestFiles(cfg, args) {
  const all = new Set([...testFiles(cfg), ...pageObjectFiles(cfg)]);
  if (args.files) return parseList(args.files);
  if (args.changed || args.staged) {
    return changedFiles(cfg.root, args.base || cfg.base, { staged: !!args.staged }).filter((f) => all.has(f));
  }
  return [...all];
}

export function cmdLint(cfg, args) {
  const files = selectTestFiles(cfg, args);
  const pos = new Set(pageObjectFiles(cfg));
  const findings = scanFiles(cfg, files, { pageObjects: pos });
  const min = SEVERITY_RANK[args.severity || 'warn'];
  const shown = findings.filter((f) => SEVERITY_RANK[f.severity] >= min);
  const errors = findings.filter((f) => f.severity === 'error');
  const byRule = {};
  for (const f of findings) byRule[f.rule] = (byRule[f.rule] || 0) + 1;

  let linter = null;
  if (cfg.lint?.command && files.length && !args['no-linter']) {
    const dir = cfg.lint.dir || '.';
    const own = files.filter((f) => dir === '.' || f.startsWith(`${dir}/`)).map((f) => relToDir(dir, f));
    const cmd = fill(cfg.lint.command, { files: own });
    const r = own.length ? run(cmd, { cwd: path.join(cfg.root, dir) }) : { status: 0, stdout: '', stderr: '' };
    linter = { cmd, status: r.status, output: tail(r.stdout + r.stderr, 60) };
  }
  const artifact = writeArtifact(cfg, args.audit ? 'audit-lint.json' : 'lint-tests.json', { files: files.length, byRule, findings, linter });
  if (args.json) { print(JSON.stringify({ files: files.length, byRule, findings, linter }, null, 2)); }
  else {
    const failed = errors.length || (linter && linter.status !== 0);
    print(`${failed ? FAIL : OK} lint-tests: ${files.length} file(s), ${errors.length} error(s), ${findings.length - errors.length} other finding(s)`);
    const limit = args.all ? Infinity : 60;
    for (const f of shown.slice(0, limit)) {
      const sev = f.severity === 'error' ? red(f.severity) : f.severity === 'warn' ? yellow(f.severity) : dim(f.severity);
      print(`  ${sev} ${f.rule}  ${f.file}:${f.line}  ${f.message}${f.test ? dim(`  [${f.test}]`) : ''}`);
    }
    if (shown.length > limit) print(dim(`  … ${shown.length - limit} more (use --all or see ${artifact})`));
    if (Object.keys(byRule).length) print(dim(`  by rule: ${Object.entries(byRule).map(([k, v]) => `${k}=${v}`).join(' ')}`));
    if (linter) print(`  linter (${linter.status === 0 ? 'ok' : red(`exit ${linter.status}`)}): ${dim(linter.cmd)}`, linter.status ? linter.output : '');
  }
  if (args['no-fail']) return 0;
  return errors.length || (linter && linter.status !== 0) ? 1 : 0;
}
