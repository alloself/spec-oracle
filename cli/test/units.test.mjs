import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globToRegExp, matchAny, relToRoot, relToDir, dirToRoot } from '../lib/paths.mjs';
import { parseJunit, classifyCase } from '../lib/junit.mjs';
import { mentions, rawIds, referencedIds } from '../lib/ids.mjs';
import { parseSpecKit, parseTagged, exampleIds } from '../lib/specs.mjs';
import { parseUnifiedZero, formatRanges } from '../lib/git.mjs';
import { testBlocks } from '../lib/tests.mjs';
import { fill } from '../lib/exec.mjs';
import { parseReport } from '../lib/cmd-mutate.mjs';
import { sparsePatterns } from '../lib/cmd-isolate.mjs';
import { DEFAULTS } from '../lib/config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = (...p) => fs.readFileSync(path.join(here, 'fixtures', ...p), 'utf8');
const PATTERN = DEFAULTS.ids.pattern;

test('globs: any-depth basename, dir/**, braces, negation', () => {
  assert.equal(globToRegExp('*.test.ts').test('src/a/b.test.ts'), true);
  assert.equal(globToRegExp('tests/**').test('tests'), true);
  assert.equal(globToRegExp('tests/**').test('tests/unit/a.py'), true);
  assert.equal(globToRegExp('tests/**').test('src/tests/a.py'), false);
  assert.equal(globToRegExp('**/*.{test,spec}.{ts,js}').test('a/b.spec.js'), true);
  assert.equal(globToRegExp('**/*.{test,spec}.{ts,js}').test('a/b.spec.md'), false);
  assert.equal(globToRegExp('src/**/*.d.ts').test('src/types.d.ts'), true);
  assert.equal(matchAny(['src/**', '!src/legacy/**'], 'src/legacy/x.ts'), false);
  assert.equal(matchAny(['src/**', '!src/legacy/**'], 'src/new/x.ts'), true);
});

test('paths: relative to root, outside root is null, sub-directories', () => {
  const root = path.resolve('/proj');
  assert.equal(relToRoot(root, path.join(root, 'src', 'a.ts')), 'src/a.ts');
  assert.equal(relToRoot(root, path.resolve('/other/x.md')), null);
  assert.equal(relToRoot(root, root), '');
  assert.equal(relToDir('frontend', 'frontend/src/a.ts'), 'src/a.ts');
  assert.equal(dirToRoot('frontend', 'src/a.ts'), 'frontend/src/a.ts');
  assert.equal(relToDir('.', 'src/a.ts'), 'src/a.ts');
});

test('junit/vitest: assertion vs type error vs import error vs pass', () => {
  const cases = parseJunit(fx('junit', 'vitest.xml'));
  const by = (id) => cases.find((c) => mentions(c.name, id));
  assert.equal(classifyCase(by('CART-003')), 'assertion');
  assert.equal(classifyCase(by('CART-004')), 'passed');
  assert.equal(classifyCase(by('CART-005')), 'error');
  assert.equal(classifyCase(cases.find((c) => c.name === 'src/broken.test.ts')), 'error');
});

test('junit/pytest: identifier names, param ids, setup and collection errors', () => {
  const cases = parseJunit(fx('junit', 'pytest.xml'));
  const by = (id) => cases.find((c) => mentions(c.name, id));
  assert.equal(classifyCase(by('CART-003')), 'assertion');
  assert.equal(classifyCase(by('CART-004')), 'passed');
  assert.equal(classifyCase(by('CART-005')), 'error');
  assert.equal(classifyCase(by('CART-006')), 'error');
  assert.equal(classifyCase(cases.find((c) => c.name === 'tests.test_broken')), 'error');
});

test('junit/phpunit: ExpectationFailedException is an assertion, <error> is not', () => {
  const cases = parseJunit(fx('junit', 'phpunit.xml'));
  const by = (id) => cases.find((c) => mentions(c.name, id));
  assert.equal(by('CART-003').file, 'tests/Feature/OrderTest.php');
  assert.equal(classifyCase(by('CART-003')), 'assertion');
  assert.equal(classifyCase(by('CART-004')), 'passed');
  assert.equal(classifyCase(by('CART-005')), 'error');
});

test('junit/playwright: CDATA bodies; any-failure accepts timeouts against an unbuilt UI', () => {
  const cases = parseJunit(fx('junit', 'playwright.xml'));
  const by = (id) => cases.find((c) => mentions(c.name, id));
  assert.match(by('CHK-004').detail, /toHaveText/);
  assert.equal(classifyCase(by('CHK-004')), 'assertion');
  assert.equal(classifyCase(by('CHK-005'), { accept: 'any-failure' }), 'assertion');
});

test('ids: bracketed and identifier styles match, unknown raw ids reported', () => {
  assert.equal(mentions('[CART-003] exactly 100 ships free', 'CART-003'), true);
  assert.equal(mentions('test_cart_003_exactly_100', 'CART-003'), true);
  assert.equal(mentions('test_cart_0031_x', 'CART-003'), false);
  assert.equal(mentions('test_shipping[cart-fr-002-boundary]', 'CART-FR-002'), true);
  assert.deepEqual(rawIds('[CART-FR-003] and ISO-8601', PATTERN), ['CART-FR-003']);
  assert.deepEqual(referencedIds('[CART-009] x', ['CART-003'], PATTERN), { known: [], unknown: ['CART-009'] });
});

test('specs: spec-kit FRs get the Spec Key, examples and clarification flags', () => {
  const c = parseSpecKit('specs/003-cart-shipping/spec.md', fx('specs', 'kit', 'specs', '003-cart-shipping', 'spec.md'));
  assert.deepEqual(c.map((x) => x.id), ['CART-FR-001', 'CART-FR-002', 'CART-FR-003']);
  assert.deepEqual(c.map((x) => x.hasExamples), [true, true, false]);
  assert.equal(c[2].clarify, true);
  const nokey = parseSpecKit('specs/007-nokey/spec.md', fx('specs', 'kit', 'specs', '007-nokey', 'spec.md'));
  assert.equal(nokey[0].id, 'S007-FR-001');
});

test('specs: Archcore tagged clauses and scenario examples', () => {
  const c = parseTagged('.archcore/checkout/payment.spec.md', fx('specs', 'arch', '.archcore', 'checkout', 'payment.spec.md'), PATTERN);
  assert.deepEqual(c.map((x) => x.id), ['CHK-004', 'CHK-005']);
  const ex = exampleIds(fx('specs', 'arch', '.archcore', 'checkout', 'payment.scenario.md'), PATTERN);
  assert.deepEqual([...ex], ['CHK-004']);
});

test('git: unified=0 hunks become changed line ranges', () => {
  const diff = [
    'diff --git a/src/cart.ts b/src/cart.ts', '--- a/src/cart.ts', '+++ b/src/cart.ts',
    '@@ -10,1 +10,1 @@', '-  if (s > 100)', '+  if (s >= 100)',
    '@@ -20,0 +21,3 @@', '+a', '+b', '+c',
    '@@ -30,2 +33,0 @@', '-x', '-y',
    'diff --git a/src/gone.ts b/src/gone.ts', '--- a/src/gone.ts', '+++ /dev/null',
  ].join('\n');
  const r = parseUnifiedZero(diff);
  assert.deepEqual(r, { 'src/cart.ts': [[10, 10], [21, 23]] });
  assert.deepEqual(formatRanges(r), ['src/cart.ts:10-10', 'src/cart.ts:21-23']);
});

test('tests: block titles for js (describe prefix), php, pest, pytest params', () => {
  const js = testBlocks('a.test.ts', "describe('shipping', () => {\n  it('[CART-003] free at 100', () => {\n    expect(1).toBe(1)\n  })\n  test.each([[1]])('[CART-004] %s', (n) => {})\n})");
  assert.deepEqual(js.map((b) => b.title), ['shipping > [CART-003] free at 100', 'shipping > [CART-004] %s']);
  const php = testBlocks('OrderTest.php', "class OrderTest {\n  public function test_cart_003_free(): void {\n    $this->assertSame(0, $x);\n  }\n  #[Test]\n  public function paysShipping(): void {}\n}");
  assert.deepEqual(php.map((b) => b.title), ['test_cart_003_free', 'paysShipping']);
  const pest = testBlocks('tests/Feature/OrderTest.php', "it('[CART-003] ships free', function () {\n  expect(1)->toBe(1);\n});");
  assert.deepEqual(pest.map((b) => b.title), ['[CART-003] ships free']);
  const py = testBlocks('tests/test_orders.py', "import pytest\n\n@pytest.mark.parametrize('q', [\n    pytest.param(2, id='cart-003-boundary'),\n])\ndef test_shipping(q):\n    assert q == 2\n\ndef test_other():\n    pass\n");
  assert.deepEqual(py.map((b) => b.title), ['test_shipping[cart-003-boundary]', 'test_other']);
  const multi = testBlocks('a.test.ts', [
    "describe('cart', () => {",
    '  it.each([',
    '    { a: 1 },',
    '    { a: 2 },',
    "  ])('[CART-001] row $a', ({ a }) => {",
    '    expect(a).toBe(1)',
    '  })',
    '  test.each`',
    '    a | b',
    '    ${1} | ${2}',
    "  `('[CART-002] $a + $b', ({ a, b }) => {})",
    "  it('[CART-003] plain', () => {})",
    '})',
  ].join('\n'));
  assert.deepEqual(multi.map((b) => b.title), ['cart > [CART-001] row $a', 'cart > [CART-002] $a + $b', 'cart > [CART-003] plain']);
  assert.equal(multi[0].line, 2);
  assert.equal(py[0].endLine, 7);
});

test('exec: placeholders, arrays quoted, Comma join', () => {
  assert.equal(fill('run {files} --o {junit}', { files: ['a b.ts', 'c.ts'], junit: 'x.xml' }), 'run "a b.ts" c.ts --o x.xml');
  assert.equal(fill('m {changedFilesComma}', { changedFilesComma: ['a', 'b'] }), 'm a,b');
  assert.equal(fill('keep {unknown}', {}), 'keep {unknown}');
});

test('mutation: stryker report scoped to changed lines', () => {
  const report = JSON.stringify({ files: { 'src/cart.ts': { mutants: [
    { mutatorName: 'EqualityOperator', replacement: 's > 100', status: 'Survived', location: { start: { line: 10, column: 7 } } },
    { mutatorName: 'ArithmeticOperator', replacement: 'a - b', status: 'Killed', location: { start: { line: 21, column: 1 } } },
    { mutatorName: 'StringLiteral', replacement: '""', status: 'Survived', location: { start: { line: 99, column: 1 } } },
  ] } } });
  const r = parseReport('stryker', report, { 'src/cart.ts': [[10, 10], [21, 23]] });
  assert.equal(r.score, 50);
  assert.deepEqual(r.survivors.map((s) => s.line), [10]);
  const sub = parseReport('stryker', report, { 'frontend/src/cart.ts': [[10, 10]] }, '/r', 'frontend');
  assert.deepEqual(sub.survivors.map((s) => s.file), ['frontend/src/cart.ts']);
});

test('mutation: infection and mutmut formats', () => {
  const inf = parseReport('infection', JSON.stringify({ stats: { msi: 70, coveredCodeMsi: 87.5 }, escaped: [{ mutator: { mutatorName: 'GreaterThan', originalFilePath: 'app/Pricing.php', originalStartLine: 12 }, diff: '-  >\n+  >=' }], uncovered: [] }), null, process.cwd());
  assert.equal(inf.coveredScore, 87.5);
  assert.equal(inf.survivors[0].mutator, 'GreaterThan');
  const mm = parseReport('mutmut', JSON.stringify({ killed: 8, survived: 2, no_tests: 0, timeout: 0 }), null);
  assert.equal(mm.score, 80);
});

test('isolate: sparse patterns anchor paths and exclude hidden reports', () => {
  const p = sparsePatterns({ paths: DEFAULTS.paths, specSource: { globs: [] }, suites: [] });
  assert.ok(p.includes('/specs/**'));
  assert.ok(p.includes('**/*.d.ts'));
  assert.ok(p.includes('!**/.spec-oracle/out/**'));
  assert.ok(p.includes('/src/**/*.test.ts') || p.some((x) => x.endsWith('*.test.ts')));
  assert.ok(!p.some((x) => x.includes('{')));
  assert.ok(!p.some((x) => x.startsWith('/src')));
});
