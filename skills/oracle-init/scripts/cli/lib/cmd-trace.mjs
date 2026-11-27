import path from 'node:path';
import { loadCriteria } from './specs.mjs';
import { collectTests } from './tests.mjs';
import { readJunit } from './junit.mjs';
import { referencedIds, parseIdList } from './ids.mjs';
import { print, writeArtifact, parseList, OK, FAIL, red, yellow, dim } from './out.mjs';

export function buildMatrix(cfg, { junit = [], scope = [] } = {}) {
  const { kind, criteria, duplicates } = loadCriteria(cfg);
  const known = criteria.map((c) => c.id);
  let tests;
  if (junit.length) {
    tests = junit.flatMap((j) => readJunit(path.resolve(cfg.root, j)).map((c) => ({ file: c.file || c.classname, title: c.name, status: c.status })));
  } else {
    tests = collectTests(cfg);
  }
  const byId = Object.fromEntries(known.map((id) => [id, []]));
  const unknown = [];
  const orphans = [];
  for (const t of tests) {
    const { known: k, unknown: u } = referencedIds(t.title, known, cfg.ids.pattern);
    for (const id of k) byId[id].push(t);
    if (u.length) unknown.push({ ...t, ids: u });
    if (!k.length && !u.length && !/\[CHAR\]/.test(t.title)) orphans.push(t);
  }
  const inScope = (id) => !scope.length || scope.includes(id);
  const missingFromSpec = scope.filter((id) => !known.includes(id));
  return {
    kind,
    criteria: criteria.length,
    tests: tests.length,
    uncovered: criteria.filter((c) => inScope(c.id) && !byId[c.id].length).map((c) => ({ id: c.id, file: c.file, line: c.line })),
    noExamples: criteria.filter((c) => inScope(c.id) && !c.hasExamples).map((c) => ({ id: c.id, file: c.file, line: c.line })),
    needsClarification: criteria.filter((c) => inScope(c.id) && c.clarify).map((c) => c.id),
    unknown: scope.length ? unknown.filter((t) => t.ids.some((id) => scope.includes(id))) : unknown,
    orphans,
    duplicates: duplicates.map((d) => ({ id: d.id, file: d.file, line: d.line })),
    missingFromSpec,
    matrix: Object.fromEntries(Object.entries(byId).filter(([id]) => inScope(id)).map(([id, ts]) => [id, ts.map((t) => ({ file: t.file, title: t.title, status: t.status }))])),
  };
}

export function cmdTrace(cfg, args) {
  const scope = parseIdList(args.ids);
  const m = buildMatrix(cfg, { junit: parseList(args.junit), scope });
  const strictFail = m.uncovered.length || m.unknown.length || m.missingFromSpec.length || m.duplicates.length || (scope.length && (m.noExamples.length || m.needsClarification.length));
  if (args.json) { print(JSON.stringify(m, null, 2)); return args.strict && strictFail ? 1 : 0; }
  const artifact = writeArtifact(cfg, 'trace.json', m);
  print(`${args.strict && strictFail ? FAIL : OK} trace: spec source ${m.kind}, ${m.criteria} criteria, ${m.tests} tests${scope.length ? `, scope ${scope.length} ID(s)` : ''}`);
  if (m.missingFromSpec.length) print(red(`  IDs not defined in any spec: ${m.missingFromSpec.join(', ')}`));
  if (m.duplicates.length) print(red(`  Duplicate definitions: ${m.duplicates.map((d) => `${d.id} (${d.file}:${d.line})`).join(', ')}`));
  if (m.uncovered.length) print(red(`  Uncovered criteria (${m.uncovered.length}): ${m.uncovered.map((u) => u.id).join(', ')}`));
  if (m.noExamples.length) print(yellow(`  Criteria without an example table (${m.noExamples.length}): ${m.noExamples.map((u) => u.id).join(', ')}`));
  if (m.needsClarification.length) print(yellow(`  Criteria marked NEEDS CLARIFICATION: ${m.needsClarification.join(', ')}`));
  if (m.unknown.length) {
    print(red(`  Tests referencing unknown IDs (${m.unknown.length}):`));
    for (const t of m.unknown.slice(0, 20)) print(`    ${t.ids.join(',')}  ${dim(`${t.file}: ${t.title}`)}`);
  }
  print(`  Orphan tests without an ID: ${m.orphans.length}${m.orphans.length ? dim(' (legacy tests: run the audit)') : ''}`);
  if (args.all) for (const t of m.orphans) print(`    ${dim(`${t.file}: ${t.title}`)}`);
  if (scope.length) for (const [id, ts] of Object.entries(m.matrix)) print(`  ${ts.length ? '✓' : red('✗')} ${id}: ${ts.length} test(s)`);
  print(dim(`details: ${artifact}`));
  return args.strict && strictFail ? 1 : 0;
}
