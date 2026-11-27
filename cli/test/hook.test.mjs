import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { DEFAULTS } from '../lib/config.mjs';
import { decide, roleFor, hookOutput } from '../lib/hook.mjs';

const root = path.join(os.tmpdir(), 'spec-oracle-hook-root');
const cfg = { ...structuredClone(DEFAULTS), root, suites: [] };
const abs = (p) => path.join(root, ...p.split('/'));
const guard = (tool, input) => decide(cfg, 'guard', tool, input).decision;
const lock = (tool, input) => decide(cfg, 'lock', tool, input).decision;

test('roles: plugin-namespaced agent types resolve', () => {
  assert.equal(roleFor(cfg, 'spec-oracle:test-author'), 'guard');
  assert.equal(roleFor(cfg, 'implementer'), 'lock');
  assert.equal(roleFor(cfg, 'Explore'), null);
  assert.equal(roleFor(cfg, undefined), null);
});

test('guard: test author reads spec, contract, tests, page objects; not implementation or reports', () => {
  assert.equal(guard('Read', { file_path: abs('src/cart.ts') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('app/Services/Pricing.php') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('orders/services.py') }), 'deny'); // default deny for unknown paths
  assert.equal(guard('Read', { file_path: abs('src/cart.d.ts') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('specs/003-cart/spec.md') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('.archcore/checkout/payment.spec.md') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('src/cart.test.ts') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('e2e/pages/checkout-page.ts') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('orders/tests/test_api.py') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('package.json') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('node_modules/@playwright/test/index.d.ts') }), 'allow');
  assert.equal(guard('Read', { file_path: abs('.spec-oracle/out/survivors.json') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('coverage/lcov-report/cart.ts.html') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('frontend/coverage/lcov.info') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('backend/.spec-oracle/out/infection.json') }), 'deny');
  assert.equal(guard('Read', { file_path: abs('tests/reports/test_monthly.py') }), 'allow');
  assert.equal(guard('Read', { file_path: path.join(os.tmpdir(), 'elsewhere', 'SKILL.md') }), 'allow');
});

test('guard: Windows backslash paths are normalized', () => {
  assert.equal(guard('Read', { file_path: `${root}\\src\\cart.ts` }), 'deny');
  assert.equal(guard('Read', { file_path: `${root}\\specs\\003\\spec.md` }), 'allow');
});

test('guard: Grep must be scoped to allowed folders; Glob lists names only', () => {
  assert.equal(guard('Grep', { pattern: 'total' }), 'deny');
  assert.equal(guard('Grep', { pattern: 'total', path: root }), 'deny');
  assert.equal(guard('Grep', { pattern: 'total', path: abs('src') }), 'deny');
  assert.equal(guard('Grep', { pattern: 'CART', path: abs('specs') }), 'allow');
  assert.equal(guard('Grep', { pattern: 'x', path: abs('tests') }), 'allow');
  assert.equal(guard('Glob', { pattern: '**/*.ts' }), 'allow');
});

test('guard: writes only to tests and test support; no shell, no foreign MCP tools', () => {
  assert.equal(guard('Write', { file_path: abs('src/cart.test.ts') }), 'allow');
  assert.equal(guard('Edit', { file_path: abs('tests/factories/order.ts') }), 'allow');
  assert.equal(guard('Write', { file_path: abs('src/cart.ts') }), 'deny');
  assert.equal(guard('Write', { file_path: abs('e2e/pages/checkout-page.ts') }), 'deny');
  assert.equal(guard('Write', { file_path: abs('specs/003/spec.md') }), 'deny');
  assert.equal(guard('Bash', { command: 'cat src/cart.ts' }), 'deny');
  assert.equal(guard('PowerShell', { command: 'Get-Content src/cart.ts' }), 'deny');
  assert.equal(guard('mcp__filesystem__read_file', { path: 'src/cart.ts' }), 'deny');
  assert.equal(guard('mcp__plugin_archcore_archcore__get_document', { path: 'x' }), 'allow');
  assert.equal(guard('Agent', { subagent_type: 'Explore', prompt: 'read src' }), 'deny');
  assert.equal(guard('Task', { prompt: 'read src' }), 'deny');
  assert.equal(guard('WebFetch', { url: 'https://example.com/repo/src/cart.ts' }), 'deny');
  assert.equal(guard('Skill', { skill: 'spec-oracle:oracle-tests' }), 'allow');
});

test('lock: implementer cannot edit tests, can edit code, page objects and factories', () => {
  assert.equal(lock('Edit', { file_path: abs('src/cart.test.ts') }), 'deny');
  assert.equal(lock('Write', { file_path: abs('tests/Feature/OrderTest.php') }), 'deny');
  assert.equal(lock('Edit', { file_path: abs('src/cart.ts') }), 'allow');
  assert.equal(lock('Edit', { file_path: abs('e2e/pages/checkout-page.ts') }), 'allow');
  assert.equal(lock('Edit', { file_path: abs('tests/factories/order.ts') }), 'allow');
  assert.equal(lock('Bash', { command: "sed -i 's/0.00/4.90/' src/cart.test.ts" }), 'deny');
  assert.equal(lock('Bash', { command: 'git checkout -- tests/Feature/OrderTest.php' }), 'deny');
  assert.equal(lock('Bash', { command: 'npx vitest run src/cart.test.ts' }), 'allow');
  assert.equal(lock('Bash', { command: 'echo x > src/cart.ts' }), 'allow');
});

test('readonly: auditor writes reports only', () => {
  assert.equal(decide(cfg, 'readonly', 'Edit', { file_path: abs('src/a.ts') }).decision, 'deny');
  assert.equal(decide(cfg, 'readonly', 'Read', { file_path: abs('src/a.ts') }).decision, 'allow');
  assert.equal(decide(cfg, 'readonly', 'Write', { file_path: abs('.spec-oracle/out/audit-report.md') }).decision, 'allow');
  assert.equal(decide(cfg, 'readonly', 'Write', { file_path: abs('src/cart.test.ts') }).decision, 'deny');
});

test('hook output: deny is reported as PreToolUse JSON, allow is silent', () => {
  const out = JSON.parse(hookOutput({ decision: 'deny', reason: 'no' }));
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(hookOutput({ decision: 'allow' }), '');
});
