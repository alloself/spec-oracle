import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG_REL, loadConfig } from './config.mjs';
import { detectSpecKind, loadCriteria } from './specs.mjs';
import { isRepo, listFiles, resolveBase } from './git.mjs';
import { matchAny } from './paths.mjs';
import { testFiles } from './tests.mjs';
import { readJunit } from './junit.mjs';
import { runSuite } from './cmd-redcheck.mjs';
import { print, OK, FAIL, red, yellow, dim, bold } from './out.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI_DIR = path.resolve(HERE, '..');

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

/** Suite and tool templates per adapter. `dir` is the package directory relative to the root. */
export const TEMPLATES = {
  vitest: (dir) => ({
    suite: { name: 'unit', level: 'unit', adapter: 'vitest', dir, run: `npx vitest run {files} --reporter=junit --outputFile={junit}`, runAll: `npx vitest run --reporter=junit --outputFile={junit}`, junit: '.spec-oracle/out/unit.xml', redAccept: 'assertion', tests: [`${pre(dir)}**/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs,vue}`, `!${pre(dir)}e2e/**`] },
    mutation: { dir, command: `npx stryker run --incremental --mutate "{changedLines}"`, report: { format: 'stryker', path: `${pre(dir)}reports/mutation/mutation.json` }, threshold: 80 },
    lint: { dir, command: `npx eslint {files}` },
  }),
  playwright: (dir) => ({
    suite: { name: 'e2e', level: 'e2e', adapter: 'playwright', dir, run: `npx playwright test {files} --reporter=junit --retries=0`, runAll: `npx playwright test --reporter=junit`, env: { PLAYWRIGHT_JUNIT_OUTPUT_FILE: '{junit}', PLAYWRIGHT_JUNIT_OUTPUT_NAME: '{junit}' }, junit: '.spec-oracle/out/e2e.xml', redAccept: 'any-failure', tests: [`${pre(dir)}e2e/**/*.spec.{ts,js}`, `${pre(dir)}tests/e2e/**/*.spec.{ts,js}`] },
  }),
  phpunit: (dir) => ({
    suite: { name: 'php', level: 'integration', adapter: 'phpunit-pest', dir, run: `php vendor/bin/phpunit {files} --log-junit {junit}`, runAll: `php vendor/bin/phpunit --log-junit {junit}`, junit: '.spec-oracle/out/php.xml', redAccept: 'assertion', tests: [`${pre(dir)}tests/**/*Test.php`] },
    mutation: { dir, command: `php vendor/bin/infection --git-diff-lines --git-diff-base={base} --only-covering-test-cases --threads=max --no-progress`, report: { format: 'infection', path: `${pre(dir)}.spec-oracle/out/infection.json` }, threshold: 80 },
    lint: { dir, command: `php vendor/bin/phpstan analyse --no-progress {files}` },
  }),
  pest: (dir) => ({
    suite: { name: 'php', level: 'integration', adapter: 'phpunit-pest', dir, run: `php vendor/bin/pest {files} --log-junit {junit}`, runAll: `php vendor/bin/pest --log-junit {junit}`, junit: '.spec-oracle/out/php.xml', redAccept: 'assertion', tests: [`${pre(dir)}tests/**/*.php`] },
    mutation: { dir, command: `php vendor/bin/infection --test-framework=pest --git-diff-lines --git-diff-base={base} --threads=max --no-progress`, report: { format: 'infection', path: `${pre(dir)}.spec-oracle/out/infection.json` }, threshold: 80, note: 'Alternative without line scoping: php vendor/bin/pest --mutate --parallel --min={threshold} (needs covers()/mutates() in tests); set report.format to exit-code.' },
  }),
  pytest: (dir, { django = false } = {}) => ({
    suite: { name: 'py', level: 'integration', adapter: 'pytest', dir, run: `python -m pytest {files} --junitxml={junit} -q${django ? ' --reuse-db' : ''}`, runAll: `python -m pytest --junitxml={junit} -q`, junit: '.spec-oracle/out/py.xml', redAccept: 'assertion', tests: [`${pre(dir)}**/test_*.py`, `${pre(dir)}**/*_test.py`, `${pre(dir)}**/tests.py`] },
    mutation: process.platform === 'win32'
      ? { dir, command: `cosmic-ray init cosmic-ray.toml .spec-oracle/out/cr.sqlite && cr-filter-git .spec-oracle/out/cr.sqlite && cosmic-ray exec cosmic-ray.toml .spec-oracle/out/cr.sqlite && cr-rate --fail-over {survivalMax} .spec-oracle/out/cr.sqlite`, report: { format: 'exit-code' }, threshold: 80, note: 'mutmut needs fork (WSL/Linux/macOS); cosmic-ray works natively on Windows.' }
      : { dir, command: `mutmut run && mutmut export-cicd-stats`, report: { format: 'mutmut', path: `${pre(dir)}mutants/mutmut-cicd-stats.json` }, threshold: 80 },
    lint: { dir, command: `ruff check --select PT,B011,B015,B017 {files}` },
  }),
};

function pre(dir) { return dir && dir !== '.' ? `${dir}/` : ''; }

function hasDep(pkg, name) {
  return !!(pkg && ((pkg.dependencies || {})[name] || (pkg.devDependencies || {})[name] || (pkg.require || {})[name] || (pkg['require-dev'] || {})[name]));
}

export function detect(root) {
  const files = listFiles(root);
  const manifests = files.filter((f) => /(?:^|\/)(?:package\.json|composer\.json|pyproject\.toml|requirements[^/]*\.txt|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|Gemfile|Cargo\.toml)$/.test(f) && f.split('/').length <= 3 && !/node_modules|vendor/.test(f));
  const stacks = [];
  for (const m of manifests) {
    const dir = path.posix.dirname(m) === '.' ? '.' : path.posix.dirname(m);
    const abs = path.join(root, m);
    const base = path.posix.basename(m);
    if (base === 'package.json') {
      const pkg = readJson(abs);
      const found = { dir, manifest: m, tools: [] };
      for (const t of ['vitest', 'jest', '@playwright/test', 'cypress', 'mocha', '@stryker-mutator/core', '@vitest/eslint-plugin', 'eslint-plugin-playwright', 'vue', 'react', 'svelte', '@angular/core', 'msw', 'fast-check']) if (hasDep(pkg, t)) found.tools.push(t);
      found.adapters = [hasDep(pkg, 'vitest') && 'vitest', hasDep(pkg, '@playwright/test') && 'playwright'].filter(Boolean);
      if (hasDep(pkg, 'jest')) found.unknown = [...(found.unknown || []), 'jest'];
      if (hasDep(pkg, 'cypress')) found.unknown = [...(found.unknown || []), 'cypress'];
      stacks.push(found);
    } else if (base === 'composer.json') {
      const c = readJson(abs);
      const found = { dir, manifest: m, tools: [] };
      for (const t of ['phpunit/phpunit', 'pestphp/pest', 'infection/infection', 'laravel/framework', 'symfony/framework-bundle', 'phpstan/phpstan-phpunit', 'zenstruck/foundry', 'dama/doctrine-test-bundle']) if (hasDep(c, t)) found.tools.push(t);
      found.adapters = [hasDep(c, 'pestphp/pest') ? 'pest' : hasDep(c, 'phpunit/phpunit') ? 'phpunit' : null].filter(Boolean);
      stacks.push(found);
    } else if (/pyproject\.toml|requirements/.test(base)) {
      const t = readText(abs).toLowerCase();
      const found = { dir, manifest: m, tools: ['pytest', 'pytest-django', 'django', 'djangorestframework', 'mutmut', 'cosmic-ray', 'hypothesis', 'factory-boy', 'model-bakery', 'respx', 'responses', 'time-machine', 'freezegun'].filter((x) => t.includes(x)) };
      found.adapters = found.tools.includes('pytest') || found.tools.includes('django') ? ['pytest'] : [];
      found.django = found.tools.includes('django');
      if (!stacks.some((s) => s.dir === dir && s.adapters.includes('pytest'))) stacks.push(found);
    } else {
      stacks.push({ dir, manifest: m, tools: [], adapters: [], unknown: [base] });
    }
  }
  const specKind = detectSpecKind(root, null);
  const dirs = ['src', 'app', 'lib', 'server', 'backend', 'frontend', 'tests', 'test', 'e2e', 'specs'].filter((d) => fs.existsSync(path.join(root, d)));
  return { root, git: isRepo(root), specKind, stacks, dirs, fileCount: files.length };
}

export function suggestConfig(d) {
  const cfg = { version: 1, specSource: { kind: d.specKind === 'none' ? 'archcore' : d.specKind }, base: 'origin/main', paths: { 'implementation+': [] }, suites: [] };
  const names = new Set();
  for (const s of d.stacks) {
    for (const a of s.adapters) {
      const t = TEMPLATES[a](s.dir, { django: s.django });
      let suite = { ...t.suite };
      if (names.has(suite.name)) suite.name = `${suite.name}-${s.dir.replace(/[^\w]+/g, '-')}`;
      if (suite.junit) suite.junit = `.spec-oracle/out/${suite.name}.xml`;
      names.add(suite.name);
      cfg.suites.push(suite);
      if (t.mutation && !cfg.mutation) cfg.mutation = t.mutation;
      if (t.lint && !cfg.lint) cfg.lint = t.lint;
    }
  }
  for (const dir of ['src', 'app', 'lib', 'server', 'backend', 'frontend']) if (d.dirs.includes(dir)) cfg.paths['implementation+'].push(`${dir}/**`);
  if (!cfg.paths['implementation+'].length) delete cfg.paths['implementation+'];
  if (!Object.keys(cfg.paths).length) delete cfg.paths;
  return cfg;
}

export function cmdDetect(root, args) {
  const d = detect(root);
  const suggestion = suggestConfig(d);
  if (args.json) { print(JSON.stringify({ detected: d, suggestion }, null, 2)); }
  else {
    print(bold('spec-oracle detect'), `  root: ${root}`, `  git: ${d.git ? 'yes' : red('no')}   spec source: ${d.specKind}   files: ${d.fileCount}`);
    for (const s of d.stacks) print(`  ${s.dir}/${path.posix.basename(s.manifest)}: adapters [${s.adapters.join(', ') || '-'}]${s.unknown?.length ? yellow(`  no shipped adapter for: ${s.unknown.join(', ')} → fill adapters/_template.md`) : ''}${s.tools.length ? dim(`  tools: ${s.tools.join(', ')}`) : ''}`);
    if (d.specKind === 'none') print(yellow('  No .specify/ or .archcore/: propose `archcore init` to the human (do not run it without consent).'));
  }
  if (args.write) {
    const file = path.join(root, CONFIG_REL);
    if (fs.existsSync(file) && !args.force) { print(`${FAIL} ${CONFIG_REL} exists (use --force to overwrite)`); return 1; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(suggestion, null, 2)}\n`);
    ensureGitignore(root);
    print(`${OK} wrote ${CONFIG_REL}. Review every command, then run: node .spec-oracle/bin/spec-oracle.mjs doctor --run`);
  } else if (!args.json) {
    print('', dim('Suggested .spec-oracle/config.json (write with --write):'), JSON.stringify(suggestion, null, 2));
  }
  return 0;
}

function ensureGitignore(root) {
  const gi = path.join(root, '.spec-oracle', '.gitignore');
  if (!fs.existsSync(gi)) fs.writeFileSync(gi, 'out/\n');
}

export function cmdDoctor(cfg, args) {
  const checks = [];
  const add = (ok, msg, hint = '') => checks.push({ ok, msg, hint });
  add(cfg.exists, `${CONFIG_REL} present`, 'run: spec-oracle detect --write');
  add(isRepo(cfg.root), 'git repository', 'git init');
  if (isRepo(cfg.root)) add(!!resolveBase(cfg.root, cfg.base), `base ref "${cfg.base}" resolves`, 'set "base" to an existing branch, e.g. main');
  const kind = detectSpecKind(cfg.root, cfg);
  add(kind !== 'none', `spec source: ${kind}`, 'propose archcore init or spec-kit');
  try {
    const { criteria, duplicates } = loadCriteria(cfg);
    add(true, `criteria parsed: ${criteria.length}`);
    add(!duplicates.length, `no duplicate criterion IDs${duplicates.length ? ` (${duplicates.map((d) => d.id).join(', ')})` : ''}`);
  } catch (e) { add(false, `spec parsing failed: ${e.message}`); }
  try { new RegExp(cfg.ids.pattern); add(true, 'ids.pattern is a valid regex'); } catch (e) { add(false, `ids.pattern invalid: ${e.message}`); }
  add(cfg.suites.length > 0, `${cfg.suites.length} suite(s) configured`, 'add suites (see core/adapter-contract.md)');
  const all = testFiles(cfg);
  for (const s of cfg.suites) {
    const mine = s.tests?.length ? all.filter((f) => matchAny(s.tests, f)) : all;
    add(!!s.run && s.run.includes('{files}'), `suite ${s.name}: run command has {files}`);
    add(!!s.run && (s.run.includes('{junit}') || Object.values(s.env || {}).some((v) => String(v).includes('{junit}'))), `suite ${s.name}: JUnit report goes to {junit}`);
    add(['unit', 'integration', 'e2e'].includes(s.level), `suite ${s.name}: level is unit|integration|e2e`);
    add(mine.length > 0, `suite ${s.name}: ${mine.length} test file(s) match`, 'check suite.tests globs');
    if (args.run && mine.length) {
      try {
        const { cases, cmd } = runSuite(cfg, s, [mine[0]]);
        add(cases.length > 0, `suite ${s.name}: ran ${mine[0]} → ${cases.length} case(s) in JUnit`, cmd);
      } catch (e) { add(false, `suite ${s.name}: ${e.message.split('\n')[0]}`, e.message.split('\n').slice(1).join('\n')); }
    }
  }
  add(!!cfg.mutation?.command, 'mutation.command configured', 'see the adapter file, section Mutation');
  const nonTestImpl = listFiles(cfg.root).filter((f) => matchAny(cfg.paths.implementation, f)).length;
  add(nonTestImpl > 0, `implementation globs match ${nonTestImpl} file(s)`, 'set paths.implementation');
  for (const c of checks) print(`  ${c.ok ? '✓' : red('✗')} ${c.msg}${!c.ok && c.hint ? dim(`  → ${c.hint}`) : ''}`);
  const bad = checks.filter((c) => !c.ok).length;
  print(`${bad ? FAIL : OK} doctor: ${checks.length - bad}/${checks.length} checks passed`);
  return bad ? 1 : 0;
}

/** Copy this CLI into <project>/.spec-oracle/bin and optionally install a git pre-commit hook. */
export function cmdInstall(root, args) {
  const dest = path.join(root, '.spec-oracle', 'bin');
  fs.mkdirSync(dest, { recursive: true });
  copyDir(CLI_DIR, dest, (rel) => !/^test(?:\/|$)/.test(rel));
  ensureGitignore(root);
  print(`${OK} installed CLI → .spec-oracle/bin (run: node .spec-oracle/bin/spec-oracle.mjs help)`);
  if (args['git-hook']) {
    const hooksDir = path.join(root, '.git', 'hooks');
    if (!fs.existsSync(hooksDir)) { print(`${FAIL} no .git/hooks directory`); return 1; }
    const hook = path.join(hooksDir, 'pre-commit');
    const body = '#!/bin/sh\n# spec-oracle: block weak tests from being committed\nnode .spec-oracle/bin/spec-oracle.mjs lint-tests --staged --severity error || exit 1\n';
    if (fs.existsSync(hook) && !fs.readFileSync(hook, 'utf8').includes('spec-oracle')) {
      fs.appendFileSync(hook, `\n${body.split('\n').slice(1).join('\n')}`);
    } else fs.writeFileSync(hook, body);
    try { fs.chmodSync(hook, 0o755); } catch { /* windows */ }
    print(`${OK} git pre-commit hook installed`);
  }
  if (args.ci) {
    const src = path.join(CLI_DIR, 'templates', `ci-${args.ci}.yml`);
    if (!fs.existsSync(src)) { print(`${FAIL} no CI template for "${args.ci}" (github, gitlab)`); return 1; }
    const target = args.ci === 'github' ? path.join(root, '.github', 'workflows', 'spec-oracle.yml') : path.join(root, '.spec-oracle', 'gitlab-ci.yml');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (!fs.existsSync(target)) fs.copyFileSync(src, target);
    print(`${OK} CI template → ${path.relative(root, target).replace(/\\/g, '/')}${args.ci === 'gitlab' ? ' (include it from .gitlab-ci.yml)' : ''}`);
  }
  return 0;
}

function copyDir(src, dest, filter, rel = '') {
  for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (!filter(r)) continue;
    if (e.isDirectory()) { fs.mkdirSync(path.join(dest, r), { recursive: true }); copyDir(src, dest, filter, r); }
    else fs.copyFileSync(path.join(src, r), path.join(dest, r));
  }
}

export { readJunit, loadConfig };
