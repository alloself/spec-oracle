// End-to-end: a throwaway git project whose "unit" suite is node:test with its JUnit reporter.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'spec-oracle.mjs');
let root;
let parent;

const write = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
// The outer node:test runner sets NODE_TEST_CONTEXT; an inner `node --test` would then skip its files.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT'));
const cli = (args, { input, cwd = root } = {}) => spawnSync(process.execPath, [CLI, ...args], { cwd, input, encoding: 'utf8', env: { ...ENV, NO_COLOR: '1', CLAUDE_PROJECT_DIR: '' } });
const withFile = (rel, text, fn) => { write(rel, text); try { fn(); } finally { fs.rmSync(path.join(root, rel), { force: true }); } };
const artifact = (name) => JSON.parse(fs.readFileSync(path.join(root, '.spec-oracle', 'out', name), 'utf8'));

const STUB = 'export function shipping(subtotal) { return -1; }\nexport function total(subtotal) { return -1; }\n';
const IMPL = 'export function shipping(subtotal) { return subtotal >= 100 ? 0 : 4.9; }\nexport function total(subtotal) { return Math.round((subtotal + shipping(subtotal)) * 100) / 100; }\n';
const TESTS = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shipping, total } from './cart.mjs';

test('[CART-001] below 100.00 pays 4.90 shipping', () => {
  assert.equal(shipping(99.99), 4.9);
  assert.equal(total(99.99), 104.89);
});

test('[CART-002] exactly 100.00 ships free', () => {
  assert.equal(shipping(100), 0);
  assert.equal(total(100), 100);
});
`;

before(() => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-oracle-it-'));
  root = path.join(parent, 'shop');
  fs.mkdirSync(root);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'spec-oracle-test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'core.autocrlf', 'false');
  write('.spec-oracle/config.json', JSON.stringify({
    version: 1,
    specSource: { kind: 'archcore' },
    base: 'main',
    suites: [{ name: 'unit', level: 'unit', run: 'node --test --test-reporter=junit --test-reporter-destination={junit} {files}', junit: '.spec-oracle/out/unit.xml', redAccept: 'assertion', tests: ['**/*.test.mjs'] }],
  }, null, 2));
  write('.archcore/cart/shipping.spec.md', '---\ntitle: "Shipping"\nstatus: accepted\n---\n\n1. [CART-001] WHEN the subtotal is below 100.00 the cart MUST charge 4.90 shipping.\n2. [CART-002] WHEN the subtotal is 100.00 or more the cart MUST charge no shipping.\n3. [CART-003] The cart MUST show the total.\n');
  write('.archcore/cart/shipping.scenario.md', '---\ntitle: "Shipping examples"\nstatus: accepted\n---\n\n### CART-001\n| subtotal | shipping | total |\n| 99.99 | 4.90 | 104.89 |\n\n### CART-002\n| subtotal | shipping | total |\n| 100.00 | 0.00 | 100.00 |\n');
  write('src/cart.mjs', STUB);
  write('src/cart.test.mjs', TESTS);
  write('.gitignore', '.spec-oracle/out/\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'slice 1: spec, contract stub, tests');
});

after(() => {
  try { spawnSync('git', ['worktree', 'prune'], { cwd: root }); } catch { /* ignore */ }
  fs.rmSync(parent, { recursive: true, force: true });
});

test('red-check: assertion failures against the stub pass the gate', () => {
  const r = cli(['red-check', '--suite', 'unit', '--ids', 'CART-001,CART-002']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const a = artifact('red-check.json');
  assert.deepEqual(a.results.map((x) => x.verdict), ['assertion', 'assertion']);
});

test('red-check: leaked values never reach the output', () => {
  const r = cli(['red-check', '--suite', 'unit', '--ids', 'CART-001']);
  assert.doesNotMatch(r.stdout, /104\.89|!==|-1/);
});

test('red-check: a vacuous test and an uncovered ID are rejected', () => {
  withFile('src/vacuous.test.mjs', "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from './cart.mjs';\ntest('[CART-003] shows a total', () => { assert.ok(total(10) !== undefined); });\n", () => {
    const r = cli(['red-check', '--suite', 'unit', '--ids', 'CART-003,CART-009']);
    assert.equal(r.status, 1);
    const kinds = artifact('red-check.json').violations.map((v) => v.kind).sort();
    assert.deepEqual(kinds, ['uncovered', 'vacuous']);
  });
});

test('red-check: a test that throws (wrong reason) is rejected', () => {
  withFile('src/throws.test.mjs', "import { test } from 'node:test';\nimport * as cart from './cart.mjs';\ntest('[CART-003] total', () => { cart.totl(1); });\n", () => {
    const r = cli(['red-check', '--suite', 'unit', '--ids', 'CART-003']);
    assert.equal(r.status, 1);
    assert.deepEqual(artifact('red-check.json').violations.map((v) => v.kind), ['wrong-reason']);
  });
});

test('red-check: a file that fails to load is a suite error, not a missing test', () => {
  withFile('src/broken.test.mjs', "import { test } from 'node:test';\nimport { totl } from './cart.mjs';\ntest('[CART-003] total', () => { totl(1); });\n", () => {
    const r = cli(['red-check', '--suite', 'unit', '--ids', 'CART-003']);
    assert.equal(r.status, 1);
    assert.ok(artifact('red-check.json').violations.some((v) => v.kind === 'suite-error'));
  });
});

test('lock: snapshot, then any test edit is detected', () => {
  assert.equal(cli(['snapshot-tests']).status, 0);
  assert.equal(cli(['verify-locked']).status, 0);
  write('src/cart.test.mjs', TESTS.replace('104.89', '104.9'));
  const r = cli(['verify-locked']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /modified\s+src\/cart\.test\.mjs/);
  write('src/cart.test.mjs', TESTS);
  assert.equal(cli(['verify-locked']).status, 0);
});

test('green: after implementation the same tests pass and the lock holds', () => {
  write('src/cart.mjs', IMPL);
  assert.equal(cli(['red-check', '--suite', 'unit', '--ids', 'CART-001,CART-002', '--expect', 'green']).status, 0);
  assert.equal(cli(['verify-locked']).status, 0);
});

test('trace: slice IDs covered, CART-003 reported uncovered', () => {
  assert.equal(cli(['trace', '--ids', 'CART-001,CART-002', '--strict']).status, 0);
  const r = cli(['trace', '--strict']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Uncovered criteria \(1\): CART-003/);
});

test('changed: sources vs base list only production files', () => {
  const r = cli(['changed', '--sources']);
  assert.equal(r.stdout.trim(), 'src/cart.mjs');
});

test('hook: test author is denied the implementation, allowed the spec', () => {
  const ask = (file) => cli(['hook'], { input: JSON.stringify({ agent_type: 'spec-oracle:test-author', tool_name: 'Read', tool_input: { file_path: path.join(root, file) }, cwd: root }) });
  const denied = ask('src/cart.mjs');
  assert.equal(denied.status, 0);
  assert.equal(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(ask('.archcore/cart/shipping.spec.md').stdout, '');
  assert.equal(ask('src/cart.test.mjs').stdout, '');
  const other = cli(['hook'], { input: JSON.stringify({ agent_type: 'Explore', tool_name: 'Read', tool_input: { file_path: path.join(root, 'src/cart.mjs') }, cwd: root }) });
  assert.equal(other.stdout, '');
  const main = cli(['hook'], { input: JSON.stringify({ tool_name: 'Read', tool_input: { file_path: path.join(root, 'src/cart.mjs') }, cwd: root }) });
  assert.equal(main.stdout, '');
  const lock = cli(['hook'], { input: JSON.stringify({ agent_type: 'spec-oracle:implementer', tool_name: 'Edit', tool_input: { file_path: path.join(root, 'src/cart.test.mjs') }, cwd: root }) });
  assert.equal(JSON.parse(lock.stdout).hookSpecificOutput.permissionDecision, 'deny');
  const garbage = cli(['hook'], { input: 'not json' });
  assert.equal(garbage.status, 0);
});

test('isolate: sparse worktree holds spec and tests but no implementation', () => {
  git('add', '-A');
  git('commit', '-q', '-m', 'slice 1: implementation');
  const r = cli(['isolate', '--name', 's2']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const wt = path.join(parent, 'shop-oracle-s2');
  assert.ok(fs.existsSync(path.join(wt, '.archcore', 'cart', 'shipping.spec.md')));
  assert.ok(fs.existsSync(path.join(wt, 'src', 'cart.test.mjs')));
  assert.ok(!fs.existsSync(path.join(wt, 'src', 'cart.mjs')));
  assert.equal(cli(['isolate', '--name', 's2', '--clean']).status, 0);
  assert.ok(!fs.existsSync(wt));
});

test('detect and doctor run on the project', () => {
  const d = JSON.parse(cli(['detect', '--json']).stdout);
  assert.equal(d.detected.specKind, 'archcore');
  const doc = cli(['doctor', '--run']);
  assert.match(doc.stdout, /suite unit: ran src\/cart\.test\.mjs/);
});

test('monorepo: project in a sub-directory of the git repository', () => {
  const mono = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-oracle-mono-'));
  const proj = path.join(mono, 'repo', 'apps', 'shop');
  const put = (rel, text) => { const f = path.join(proj, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  const g = (...a) => spawnSync('git', a, { cwd: path.join(mono, 'repo'), encoding: 'utf8' });
  const run = (args) => spawnSync(process.execPath, [CLI, ...args], { cwd: proj, encoding: 'utf8', env: { ...ENV, NO_COLOR: '1' } });
  try {
    fs.mkdirSync(proj, { recursive: true });
    g('init', '-q', '-b', 'main'); g('config', 'user.name', 'spec-oracle-test'); g('config', 'user.email', 'test@example.invalid');
    fs.writeFileSync(path.join(mono, 'repo', 'README.md'), 'monorepo\n');
    fs.mkdirSync(path.join(mono, 'repo', 'apps', 'other', 'src'), { recursive: true });
    fs.writeFileSync(path.join(mono, 'repo', 'apps', 'other', 'src', 'x.mjs'), 'export const x = 1;\n');
    put('.spec-oracle/config.json', JSON.stringify({ version: 1, specSource: { kind: 'archcore' }, base: 'main', suites: [] }));
    put('.archcore/a/a.spec.md', '---\ntitle: "A"\nstatus: accepted\n---\n\n1. [SHOP-001] WHEN x the shop MUST y.\n');
    put('src/shop.mjs', 'export const y = 1;\n');
    put('src/shop.test.mjs', "test('[SHOP-001] y', () => {});\n");
    g('add', '-A'); g('commit', '-q', '-m', 'init');
    put('src/shop.mjs', 'export const y = 2;\n');
    fs.writeFileSync(path.join(mono, 'repo', 'apps', 'other', 'src', 'x.mjs'), 'export const x = 2;\n');
    const changed = run(['changed', '--sources']);
    assert.equal(changed.stdout.trim(), 'src/shop.mjs', changed.stdout + changed.stderr);
    const lines = run(['changed', '--sources', '--format', 'json']);
    assert.deepEqual(JSON.parse(lines.stdout), { 'src/shop.mjs': [[1, 1]] });
    const iso = run(['isolate', '--name', 'm1']);
    assert.equal(iso.status, 0, iso.stdout + iso.stderr);
    const wtProj = path.join(mono, 'repo-oracle-m1', 'apps', 'shop');
    assert.ok(fs.existsSync(path.join(wtProj, '.archcore', 'a', 'a.spec.md')));
    assert.ok(fs.existsSync(path.join(wtProj, 'src', 'shop.test.mjs')));
    assert.ok(!fs.existsSync(path.join(wtProj, 'src', 'shop.mjs')));
    assert.ok(!fs.existsSync(path.join(mono, 'repo-oracle-m1', 'apps', 'other', 'src', 'x.mjs')));
    assert.ok(!fs.existsSync(path.join(mono, 'repo', 'apps', 'shop-oracle-m1')));
    assert.equal(run(['isolate', '--name', 'm1', '--clean']).status, 0);
  } finally {
    spawnSync('git', ['worktree', 'prune'], { cwd: path.join(mono, 'repo') });
    fs.rmSync(mono, { recursive: true, force: true });
  }
});
