import fs from 'node:fs';
import path from 'node:path';
import { langOf, testBlocks } from './tests.mjs';
import { hasAnyId } from './ids.mjs';

// ---- assertion classifiers per language ------------------------------------------------------

const A = {
  js: {
    any: /\bexpect(?:\.soft|\.poll)?\s*\(|\bassert(?:\.\w+)?\s*\(|\.should\s*\(|\b(?:assert|expect|verify)[A-Z]\w*\s*\(/,
    weak: /\.(?:toBeDefined|toBeTruthy|toBeFalsy|toBeUndefined)\(\s*\)|\.not\.toBe(?:Null|Undefined)\(\s*\)|\bassert\.ok\(|\bassert\(\s*\w+\s*\)/,
    mock: /\.toHaveBeenCalled\w*\(|\.toHaveBeenNthCalledWith\(|\.toHaveBeenLastCalledWith\(|\bverify\(\s*\w+\s*\)\./,
    status: /\.status(?:Code)?\s*(?:\(\s*\))?\s*\)\s*\.toBe\(\s*\d{3}\s*\)|\.toHaveStatus\(|\bexpect\([^)]*\.ok\(\)\)\.toBe\(true\)|\.toBeOK\(\)/,
    visible: /\.(?:toBeVisible|toBeAttached|toBeHidden|toBeInViewport|toHaveURL|toHaveTitle)\(|\.toHaveCount\(\s*[1-9]?\s*\)|\.toBeGreaterThan\(\s*0\s*\)/,
    snapshot: /\.(?:toMatchSnapshot|toMatchInlineSnapshot|toMatchFileSnapshot|toHaveScreenshot|toMatchAriaSnapshot)\(/,
    tautology: /\bexpect\(\s*(true|false|1|0|null)\s*\)\.(?:toBe|toEqual)\(\s*\1\s*\)|\bexpect\(\s*(\w+)\s*\)\.(?:toBe|toEqual|toStrictEqual)\(\s*\2\s*\)/,
    recomputed: /\.(?:toBe|toEqual|toStrictEqual)\((?=[^)]*(?:\.reduce\(|\.map\(|Math\.|[A-Za-z_$][\w$.]*\s*[*/+-]\s*[A-Za-z_$(]))/,
  },
  php: {
    any: /(?:\$this|self|static)\s*(?:->|::)\s*assert\w+\s*\(|->assert\w+\s*\(|\bexpect\s*\(|->expectException\w*\s*\(|::assert\w+\s*\(/,
    weak: /assert(?:NotNull|NotEmpty|IsArray|IsString|IsInt|IsObject|IsBool|IsNumeric)\s*\(|->(?:not->)?toBe(?:Truthy|Falsy)\(\)|->not->toBeNull\(\)|->toBeArray\(\)|assertTrue\(\s*\$\w+\s*\)/,
    mock: /->shouldHaveReceived\(|->shouldReceive\(|->expects\s*\(|(?:Queue|Event|Bus|Notification|Job)::assert(?:Pushed|Dispatched|SentTo|NotPushed|NotDispatched)\w*\(|->assertDispatched\(/,
    status: /->assert(?:Status|Ok|Created|NoContent|Successful|Accepted|Found|Redirect|NotFound|Forbidden|Unauthorized)\s*\(|assertResponse(?:IsSuccessful|StatusCodeSame)\s*\(/,
    visible: /->assertSee\(|->assertVisible\(|->assertPresent\(/,
    snapshot: /assertMatches\w*Snapshot\(|->toMatchSnapshot\(/,
    tautology: /assertTrue\(\s*true\s*\)|assertFalse\(\s*false\s*\)|expect\(\s*true\s*\)->toBeTrue\(\)|assert(?:Equals|Same)\(\s*(\$\w+)\s*,\s*\1\s*\)/,
    recomputed: /assert(?:Same|Equals)\(\s*(?:[^,]*\$\w+\s*[*/+-]|[A-Z]\w*::\w+\(|\$\w+->\w+\()/,
  },
  py: {
    any: /^\s*assert\b|\.assert\w*\s*\(|self\.assert\w+\s*\(|\bpytest\.raises\s*\(|\bassert_\w+\s*\(|\bexpect\s*\(/,
    weak: /^\s*assert\s+(?:not\s+)?[\w.\[\]'"()]+\s*(?:#.*)?$|\bis not None\s*(?:#.*)?$|assertIsNotNone\(|assertTrue\(\s*\w+\s*\)|^\s*assert\s+len\([^)]*\)\s*>\s*0/,
    mock: /\.assert_(?:called|not_called|any_call|has_calls)\w*\(|\.call_count\b|\.called\b/,
    status: /status_code\s*==\s*\d{3}|assertEqual\(\s*\w+\.status_code|\.status_code\s*==\s*status\.|assert\s+\w+\.ok\b|assertStatus\w*\(/,
    visible: /\.to_be_visible\(|\.to_have_url\(|\.to_be_attached\(/,
    snapshot: /snapshot\.assert_match\(|==\s*snapshot\b/,
    tautology: /^\s*assert\s+True\s*$|assertTrue\(\s*True\s*\)|^\s*assert\s+(\w+)\s*==\s*\1\s*$/,
    recomputed: /^\s*assert\s+.*==\s*(?=.*(?:sum\(|\w\s*[*/+-]\s*\w|\.calculate|\.compute))/,
  },
};
A.go = { ...A.js, any: /\bt\.(?:Error|Fatal|Fail)\w*\(|\bassert\.\w+\(|\brequire\.\w+\(/ };
A.other = { any: /assert|expect|verify|should/i, weak: /$^/, mock: /$^/, status: /$^/, visible: /$^/, snapshot: /$^/, tautology: /$^/, recomputed: /$^/ };

const LINE_RULES = [
  { id: 'sleep', sev: 'error', langs: ['js'], re: /\bwaitForTimeout\s*\(|new Promise\(\s*\(?\s*\w*\s*\)?\s*=>\s*setTimeout|\bsetTimeout\s*\(/, msg: 'Fixed wait; use a fake clock or a retrying assertion' },
  { id: 'sleep', sev: 'error', langs: ['php'], re: /\b(?:u?sleep|time_nanosleep)\s*\(/, msg: 'Fixed wait; use a fake clock (travel/freezeTime) or wait for a condition' },
  { id: 'sleep', sev: 'error', langs: ['py'], re: /\btime\.sleep\s*\(|^\s*sleep\s*\(|asyncio\.sleep\(\s*[1-9]/, msg: 'Fixed wait; use time-machine/freezegun or wait for a condition' },
  { id: 'skipped', sev: 'warn', langs: ['js'], re: /\b(?:it|test|describe)\.(?:skip|todo|fixme)\b|\bx(?:it|describe|test)\s*\(/, msg: 'Disabled test' },
  { id: 'skipped', sev: 'warn', langs: ['php'], re: /markTestSkipped\s*\(|markTestIncomplete\s*\(|->skip\s*\(|->todo\s*\(/, msg: 'Disabled test' },
  { id: 'skipped', sev: 'warn', langs: ['py'], re: /@pytest\.mark\.skip\b(?!if)|@unittest\.skip\b|pytest\.skip\s*\(/, msg: 'Disabled test' },
  { id: 'focused', sev: 'error', langs: ['js'], re: /\b(?:it|test|describe)\.only\b|\bf(?:it|describe)\s*\(/, msg: 'Focused test hides the rest of the suite' },
  { id: 'focused', sev: 'error', langs: ['php'], re: /->only\s*\(\s*\)/, msg: 'Focused test hides the rest of the suite' },
  { id: 'force-action', sev: 'warn', langs: ['js'], re: /\bforce\s*:\s*true\b/, msg: 'Action bypasses actionability checks' },
  { id: 'force-action', sev: 'warn', langs: ['py'], re: /\bforce\s*=\s*True\b/, msg: 'Action bypasses actionability checks' },
];

const E2E_LINE_RULES = [
  { id: 'index-locator', sev: 'warn', re: /\.nth\(\s*\d+\s*\)|\.first\(\s*\)|\.last\(\s*\)|:nth-child\(|:nth-of-type\(|\/\/[^'"`]*\[\d+\]/, msg: 'Positional locator; scope from a container by role/text' },
];

const CONTROL = /^\s*(?:if\s*\(|if\s+|for\s*\(|for\s+|foreach\s*\(|while\s*[( ]|try\s*[{:]|try$|switch\s*\(|elif\s|else\b|catch\b|except\b)/;

export const SEVERITY_RANK = { error: 3, warn: 2, info: 1 };

function isE2EFile(file, text) {
  return /(?:^|\/)e2e\//.test(file) || /@playwright\/test|cypress|playwright\.sync_api|from playwright|webdriverio|selenium/.test(text);
}

function lineIndent(s) { return s.match(/^\s*/)[0].length; }

/** Scan one file. Returns findings [{ rule, severity, file, line, test, message }]. */
export function scanFile(file, text, { idPattern, pageObject = false, cfgSmells = {} } = {}) {
  const lang = langOf(file);
  const a = A[lang] || A.other;
  const findings = [];
  const add = (rule, severity, line, message, test = '') => {
    if ((cfgSmells.disable || []).includes(rule)) return;
    findings.push({ rule, severity: cfgSmells.severity?.[rule] || severity, file, line, test, message });
  };
  const lines = text.split(/\r?\n/);

  // Page objects: only readiness guards allowed.
  if (pageObject) {
    lines.forEach((l, i) => {
      if (a.any.test(l) && !/toBeVisible|toBeHidden|toHaveURL|toBeAttached|toBeEnabled|waitFor|to_be_visible|to_have_url/.test(l)) {
        add('assert-in-page-object', 'warn', i + 1, 'Business assertion inside a page object; move it into the test');
      }
    });
    lines.forEach((l, i) => { for (const r of E2E_LINE_RULES) if (r.re.test(l)) add(r.id, r.sev, i + 1, r.msg); });
    return findings;
  }

  const e2e = isE2EFile(file, text);
  lines.forEach((l, i) => {
    if (/^\s*(?:\/\/|#(?!\[)|\*)/.test(l)) return;
    for (const r of LINE_RULES) if (r.langs.includes(lang) && r.re.test(l)) add(r.id, r.sev, i + 1, r.msg);
    if (e2e) for (const r of E2E_LINE_RULES) if (r.re.test(l)) add(r.id, r.sev, i + 1, r.msg);
  });

  for (const b of testBlocks(file, text)) {
    const body = b.lines; // includes the header line (one-liner tests)
    const asserts = body.filter((x) => !/^\s*(?:\/\/|#(?!\[))/.test(x.text) && a.any.test(x.text));
    const title = b.title;
    if (idPattern && !hasAnyId(title, idPattern) && !/\[CHAR\]/.test(title)) {
      add('missing-id', 'info', b.line, 'Test name carries no criterion ID', title);
    }
    if (!asserts.length) { add('no-assertion', 'error', b.line, 'Test has no assertion', title); continue; }
    for (const x of asserts) if (a.tautology.test(x.text)) add('tautology', 'error', x.n, 'Assertion can never fail', title);
    const kinds = asserts.map((x) => {
      if (a.snapshot.test(x.text)) return 'snapshot';
      if (a.mock.test(x.text)) return 'mock';
      if (a.status.test(x.text)) return 'status';
      if (a.weak.test(x.text)) return 'weak';
      if (a.visible.test(x.text)) return 'visible';
      return 'strong';
    });
    const only = (k) => kinds.every((x) => x === k);
    if (!kinds.includes('strong')) {
      if (only('mock')) add('mock-call-only', 'error', b.line, 'Only assertions are on test doubles; assert the outcome', title);
      else if (only('snapshot')) add('snapshot-oracle', 'warn', b.line, 'Snapshot is the only oracle; assert the criterion\'s values', title);
      else if (kinds.includes('status') && kinds.every((k) => k === 'status' || k === 'weak' || k === 'visible')) add('status-only', 'error', b.line, 'Only the status code is asserted; assert body values and read back', title);
      else if (kinds.every((k) => k === 'weak')) add('weak-only', 'error', b.line, 'Only weak matchers; assert exact values', title);
      else if (kinds.every((k) => k === 'visible' || k === 'weak')) add('visible-only', 'warn', b.line, 'Only visibility/URL/count checks; assert exact text on the specific entity', title);
      else if (kinds.every((k) => k === 'weak' || k === 'mock' || k === 'visible')) add('weak-only', 'error', b.line, 'No strong assertion; assert exact values', title);
    }
    for (const x of asserts) if (a.recomputed.test(x.text)) add('recomputed-oracle', 'warn', x.n, 'Expected value looks computed; copy the literal from the spec example', title);
    // conditional assertions: an assertion nested deeper than a control-flow line that precedes it
    const ctrl = body.slice(1).filter((x) => CONTROL.test(x.text));
    for (const c of ctrl) {
      const ind = lineIndent(c.text);
      if (asserts.some((x) => x.n > c.n && lineIndent(x.text) > ind)) { add('conditional-assertion', 'error', c.n, 'Assertion inside control flow; parametrize instead', title); break; }
    }
  }
  return findings;
}

export function scanFiles(cfg, files, { pageObjects = new Set() } = {}) {
  const findings = [];
  for (const f of files) {
    let text;
    try { text = fs.readFileSync(path.join(cfg.root, f), 'utf8'); } catch { continue; }
    findings.push(...scanFile(f, text, { idPattern: cfg.ids.pattern, pageObject: pageObjects.has(f), cfgSmells: cfg.smells }));
  }
  return findings;
}
