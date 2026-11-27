import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { testFiles } from './tests.mjs';
import { ensureOut } from './config.mjs';
import { print, OK, FAIL, red, dim } from './out.mjs';

const LOCK = 'test-lock.json';

function hashes(cfg) {
  const out = {};
  for (const f of testFiles(cfg)) {
    const buf = fs.readFileSync(path.join(cfg.root, f));
    out[f] = crypto.createHash('sha256').update(buf.toString('utf8').replace(/\r\n/g, '\n')).digest('hex');
  }
  return out;
}

export function cmdSnapshot(cfg) {
  const files = hashes(cfg);
  const file = path.join(ensureOut(cfg), LOCK);
  fs.writeFileSync(file, `${JSON.stringify({ createdAt: new Date().toISOString(), files }, null, 2)}\n`);
  print(`${OK} snapshot-tests: locked ${Object.keys(files).length} test file(s) → ${path.relative(cfg.root, file).replace(/\\/g, '/')}`);
  return 0;
}

export function cmdVerifyLocked(cfg) {
  const file = path.join(cfg.outAbs, LOCK);
  if (!fs.existsSync(file)) { print(`${FAIL} verify-locked: no snapshot. Run snapshot-tests right after the red check.`); return 1; }
  const before = JSON.parse(fs.readFileSync(file, 'utf8')).files;
  const now = hashes(cfg);
  const modified = Object.keys(before).filter((f) => f in now && now[f] !== before[f]);
  const deleted = Object.keys(before).filter((f) => !(f in now));
  const added = Object.keys(now).filter((f) => !(f in before));
  const ok = !modified.length && !deleted.length && !added.length;
  print(`${ok ? OK : FAIL} verify-locked: ${Object.keys(before).length} locked test file(s)`);
  for (const f of modified) print(`  ${red('modified')} ${f}`);
  for (const f of deleted) print(`  ${red('deleted')}  ${f}`);
  for (const f of added) print(`  ${red('added')}    ${f}`);
  if (!ok) print(dim('  The implementer must not change tests. Revert these changes, or route them through the test author with a spec change approved by the human.'));
  return ok ? 0 : 1;
}
