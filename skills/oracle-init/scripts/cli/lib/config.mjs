import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { matchAny } from './paths.mjs';

export const CONFIG_REL = '.spec-oracle/config.json';

const CODE_EXT = '{js,jsx,ts,tsx,mjs,cjs,vue,svelte}';

export const DEFAULTS = {
  version: 1,
  specSource: { kind: 'auto', globs: [] },
  ids: { pattern: '[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\\d{3}' },
  base: 'origin/main',
  outDir: '.spec-oracle/out',
  paths: {
    // Denied to the test author (used for messages; anything not allowed is denied anyway).
    implementation: ['src/**', 'app/**', 'lib/**', 'server/**', 'backend/**', 'frontend/**'],
    // Public contract the test author may read even inside implementation folders.
    contracts: ['**/*.d.ts', 'contracts/**', '**/contracts/**', '**/openapi*.{json,yaml,yml}', '**/*.schema.json'],
    // Test files: written by the test author, locked for the implementer.
    tests: [
      `**/*.{test,spec}.${CODE_EXT}`, '**/__tests__/**', 'tests/**', 'test/**', 'e2e/**',
      '**/test_*.py', '**/*_test.py', '**/tests.py', '**/tests/**/*.py', '**/*Test.php', '**/*_test.go',
    ],
    // Test support: readable and writable by the test author, not locked (implementer may need to extend factories).
    testSupport: ['tests/support/**', 'tests/fixtures/**', 'tests/factories/**', 'tests/helpers/**', 'e2e/fixtures/**', '**/conftest.py', '**/factories.py', 'database/factories/**', 'tests/Pest.php', 'tests/TestCase.php'],
    // Page objects: readable by the test author, written by the pom-author / implementer, not locked.
    pageObjects: ['e2e/pages/**', 'tests/e2e/pages/**', '**/page-objects/**', '**/pageobjects/**', 'e2e/components/**'],
    specs: ['specs/**', '.specify/**', '.archcore/**'],
    readable: [
      'README*', 'AGENTS.md', 'package.json', 'composer.json', 'pyproject.toml', 'requirements*.txt', 'setup.cfg', 'tsconfig*.json',
      'vitest.config.*', 'vitest.workspace.*', 'vite.config.*', 'playwright.config.*', 'jest.config.*', 'phpunit.xml*', 'pytest.ini', 'tox.ini',
      'infection.json*', 'stryker.config.*', '.spec-oracle/config.json', '.spec-oracle/adapter.md',
    ],
    thirdParty: ['node_modules/**', 'vendor/**', '.venv/**', 'venv/**'],
    // Never readable by the test author: reports contain source code or actual values.
    hidden: ['**/.spec-oracle/out/**', '**/coverage/**', '**/reports/mutation/**', '**/mutants/**', '**/.stryker-tmp/**', 'infection*.log', '**/mutation*.json', '**/test-results/**', '**/playwright-report/**', '**/htmlcov/**', '**/.pytest_cache/**', '**/.coverage', '**/coverage*.xml', '**/clover.xml', '**/lcov.info'],
  },
  isolation: {
    default: 'deny',
    allowTools: ['mcp__plugin_archcore_archcore__get_document', 'mcp__plugin_archcore_archcore__search_documents', 'mcp__plugin_archcore_archcore__list_documents', 'mcp__plugin_archcore_archcore__list_relations'],
  },
  roles: {
    'test-author': 'guard',
    implementer: 'lock',
    'pom-author': 'lock',
    'test-auditor': 'readonly',
  },
  suites: [],
  redCheck: { assertionPatterns: [], errorPatterns: [] },
  mutation: null,
  lint: null,
  smells: { disable: [], severity: {} },
};

export function findRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_REL))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: start, encoding: 'utf8' });
  if (git.status === 0 && git.stdout.trim()) return path.resolve(git.stdout.trim());
  return path.resolve(start);
}

function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over === undefined ? base : over;
  if (base && typeof base === 'object' && over && typeof over === 'object') {
    const out = { ...base };
    for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
    return out;
  }
  return over === undefined ? base : over;
}

export function loadConfig(root, { required = false } = {}) {
  const file = path.join(root, CONFIG_REL);
  let user = {};
  let exists = false;
  if (fs.existsSync(file)) {
    exists = true;
    const raw = fs.readFileSync(file, 'utf8');
    try { user = JSON.parse(raw); } catch (e) { throw new Error(`${CONFIG_REL}: invalid JSON (${e.message})`); }
  } else if (required) {
    throw new Error(`${CONFIG_REL} not found in ${root}. Run oracle-init (spec-oracle detect --write) first.`);
  }
  // `paths.<key>+` entries extend defaults instead of replacing them.
  const cfg = deepMerge(DEFAULTS, user);
  for (const [k, v] of Object.entries(user.paths || {})) {
    if (k.endsWith('+')) cfg.paths[k.slice(0, -1)] = [...(DEFAULTS.paths[k.slice(0, -1)] || []), ...v];
  }
  cfg.root = root;
  cfg.exists = exists;
  cfg.outAbs = path.join(root, cfg.outDir);
  return cfg;
}

export function suiteByName(cfg, name) {
  const s = cfg.suites.find((x) => x.name === name);
  if (!s) throw new Error(`Unknown suite "${name}". Configured: ${cfg.suites.map((x) => x.name).join(', ') || '(none)'}`);
  return s;
}

/** Path categories for a project-relative path. */
export function classify(cfg, rel) {
  const p = cfg.paths;
  return {
    hidden: matchAny(p.hidden, rel),
    pageObject: matchAny(p.pageObjects, rel),
    testSupport: matchAny(p.testSupport, rel),
    test: matchAny(p.tests, rel) || cfg.suites.some((s) => matchAny(s.tests, rel)),
    contract: matchAny(p.contracts, rel),
    spec: matchAny(p.specs, rel) || matchAny(cfg.specSource.globs, rel),
    readable: matchAny(p.readable, rel),
    thirdParty: matchAny(p.thirdParty, rel),
    implementation: matchAny(p.implementation, rel),
  };
}

/** A locked test file: test, but not a page object or test support. */
export function isLockedTest(cfg, rel) {
  const c = classify(cfg, rel);
  return c.test && !c.pageObject && !c.testSupport && !c.spec;
}

export function ensureOut(cfg) {
  fs.mkdirSync(cfg.outAbs, { recursive: true });
  return cfg.outAbs;
}
