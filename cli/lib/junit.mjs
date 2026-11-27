import fs from 'node:fs';
import { parseXml, walkNodes } from './xml.mjs';

/**
 * Parse a JUnit/xUnit XML report into flat test cases:
 * { name, classname, file, suite, status: passed|failure|error|skipped, type, message, detail }
 */
export function parseJunit(xml) {
  const root = parseXml(xml);
  const cases = [];
  for (const [node, parents] of walkNodes(root)) {
    if (node.name === 'testcase') {
      const suite = [...parents].reverse().find((p) => p.name === 'testsuite');
      const fail = node.children.find((c) => c.name === 'failure');
      const err = node.children.find((c) => c.name === 'error');
      const skip = node.children.find((c) => c.name === 'skipped');
      const el = err || fail;
      cases.push({
        name: node.attrs.name ?? '',
        classname: node.attrs.classname ?? '',
        file: node.attrs.file ?? suite?.attrs.file ?? '',
        suite: suite?.attrs.name ?? '',
        status: err ? 'error' : fail ? 'failure' : skip ? 'skipped' : 'passed',
        type: el?.attrs.type ?? '',
        message: el?.attrs.message ?? '',
        detail: (el?.text ?? '').trim().slice(0, 4000),
      });
    }
  }
  // Suites that errored before producing any testcase (collection/import errors).
  for (const [node] of walkNodes(root)) {
    if (node.name !== 'testsuite') continue;
    const hasCases = node.children.some((c) => c.name === 'testcase');
    const errors = Number(node.attrs.errors || 0) + Number(node.attrs.failures || 0);
    if (!hasCases && errors > 0) {
      const errEl = node.children.find((c) => c.name === 'error' || c.name === 'failure' || c.name === 'system-err');
      cases.push({
        name: node.attrs.name || '(suite)', classname: '', file: node.attrs.file || '', suite: node.attrs.name || '',
        status: 'error', type: errEl?.attrs?.type || 'SuiteError', message: errEl?.attrs?.message || 'suite failed before running tests',
        detail: (errEl?.text || '').trim().slice(0, 4000),
      });
    }
  }
  return cases;
}

export function readJunit(file) {
  return parseJunit(fs.readFileSync(file, 'utf8'));
}

const COMPILE = [
  /SyntaxError/, /Cannot find module/, /Failed to (?:load|resolve) (?:url|import)/i, /Transform failed/, /\bTS\d{4}\b/,
  /ModuleNotFoundError/, /ImportError/, /ParseError/, /Class ["'].*["'] not found/, /Call to undefined (?:function|method)/,
  /error while loading/i, /collection failure|ERROR collecting/i, /is not exported by/, /does not provide an export named/,
];
const ASSERTION = [
  /AssertionError/, /ExpectationFailedException/, /AssertionFailedError/, /AssertionFailed/, /ComparisonFailure/,
  /Failed asserting/, /\bexpect\(/, /DID NOT RAISE/, /^E\s+assert\b/m, /\bassert .* (?:==|!=|is|in) /, /toHave[A-Z]\w*|toBe[A-Z]?\w*|toEqual|toMatch|toContain|toThrow/,
  /Expected[:\s]/, /Received[:\s]/, /expected .* to /i,
];
const RUNTIME = [
  /TypeError/, /ReferenceError/, /RangeError/, /AttributeError/, /KeyError/, /IndexError/, /NameError/, /ZeroDivisionError/,
  /NotImplemented/, /not implemented/i, /UnboundLocalError/, /RecursionError/, /\bError\b(?!.*(?:expect|assert))/,
];

/**
 * Why did a case fail? → 'assertion' | 'error' | 'passed' | 'skipped'.
 * accept: 'assertion' (strict) or 'any-failure' (e2e against unbuilt UI).
 */
export function classifyCase(tc, { accept = 'assertion', assertionPatterns = [], errorPatterns = [] } = {}) {
  if (tc.status === 'passed' || tc.status === 'skipped') return tc.status;
  const head = `${tc.type} ${tc.message}`;
  const all = `${head}\n${tc.detail}`;
  const extraErr = errorPatterns.map((p) => new RegExp(p));
  const extraOk = assertionPatterns.map((p) => new RegExp(p));
  if (COMPILE.some((r) => r.test(all)) || extraErr.some((r) => r.test(all))) return 'error';
  if (tc.status === 'error') return 'error';
  if (accept === 'any-failure') return 'assertion';
  if (extraOk.some((r) => r.test(all))) return 'assertion';
  // The type attribute is the most reliable signal when present.
  if (tc.type) {
    if (ASSERTION.slice(0, 5).some((r) => r.test(tc.type))) return 'assertion';
    if (RUNTIME.slice(0, -1).some((r) => r.test(tc.type))) return 'error';
  }
  if (ASSERTION.some((r) => r.test(head))) return 'assertion';
  if (RUNTIME.slice(0, -1).some((r) => r.test(head))) return 'error';
  if (ASSERTION.some((r) => r.test(all))) return 'assertion';
  if (RUNTIME.some((r) => r.test(all))) return 'error';
  return 'assertion';
}

/** One-line, value-free reason, safe to pass back to an isolated test author. */
export function safeReason(tc) {
  const t = tc.type || (tc.message.match(/^([A-Za-z_.\\]+(?:Error|Exception))/)?.[1]) || tc.status;
  return t.split(/[\\.]/).pop();
}
