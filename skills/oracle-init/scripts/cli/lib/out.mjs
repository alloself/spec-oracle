import fs from 'node:fs';
import path from 'node:path';
import { ensureOut } from './config.mjs';

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const red = c(31);
export const green = c(32);
export const yellow = c(33);
export const dim = c(2);
export const bold = c(1);

export const OK = green('PASS');
export const FAIL = red('FAIL');

export function print(...lines) {
  for (const l of lines) process.stdout.write(`${l}\n`);
}

/** Write a JSON artifact into .spec-oracle/out (hidden from the test author). */
export function writeArtifact(cfg, name, data) {
  const dir = ensureOut(cfg);
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return path.relative(cfg.root, file).replace(/\\/g, '/');
}

export function parseList(s) {
  if (!s || s === true) return [];
  return String(s).split(/[,\n]+/).map((x) => x.trim()).filter(Boolean);
}
