import fs from 'node:fs';
import path from 'node:path';
import { git, isRepo, listFiles, repoPrefix } from './git.mjs';
import { loadConfig, classify } from './config.mjs';
import { toPosix } from './paths.mjs';
import { print, OK, FAIL, red, yellow, dim } from './out.mjs';

/** gitignore patterns have no {a,b} alternation: expand it. */
export function expandBraces(glob) {
  const m = /\{([^{}]*)\}/.exec(glob);
  if (!m) return [glob];
  return m[1].split(',').flatMap((alt) => expandBraces(glob.slice(0, m.index) + alt + glob.slice(m.index + m[0].length)));
}

/**
 * Turn a project glob into a sparse-checkout (gitignore) pattern. Sparse patterns are relative to the
 * repository root, so a project living in a sub-directory (monorepo) gets its prefix prepended.
 */
export function anchor(glob, prefix = '') {
  let s = toPosix(glob);
  if (!prefix) {
    if (!s.includes('/')) return s; // basename pattern: matches at any depth
    return s.startsWith('/') || s.startsWith('**') ? s : `/${s}`;
  }
  s = s.replace(/^\/+/, '');
  if (!s.includes('/')) s = `**/${s}`;
  return `/${prefix.replace(/\/*$/, '/')}${s}`;
}

/** gitignore-style sparse-checkout patterns for everything the test author may see. */
export function sparsePatterns(cfg, prefix = '') {
  const p = cfg.paths;
  const globs = [...p.specs, ...(cfg.specSource.globs || []), ...p.contracts, ...p.tests, ...p.testSupport, ...p.pageObjects, ...p.readable,
    ...cfg.suites.flatMap((s) => (s.tests || []).filter((g) => !g.startsWith('!')))].flatMap(expandBraces);
  const allow = [...new Set(globs.map((g) => anchor(g, prefix)))];
  const deny = [...new Set(p.hidden.flatMap(expandBraces).map((h) => `!${anchor(h, prefix)}`))];
  return [...allow, ...deny];
}

/** Project-relative files with uncommitted changes. */
function dirtyFiles(root) {
  const tracked = (git(root, ['diff', '--relative', '--name-only', '-z', 'HEAD'], { allowFail: true }) || '').split('\0');
  const untracked = (git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { allowFail: true }) || '').split('\0');
  return [...new Set([...tracked, ...untracked].filter(Boolean).map(toPosix))];
}

export function cmdIsolate(cfg, args) {
  const root = cfg.root;
  if (!isRepo(root)) { print(`${FAIL} isolate: not a git repository`); return 1; }
  const name = String(args.name || 'slice').replace(/[^\w.-]+/g, '-');
  // Default: next to the repository (never inside its working tree, even for a project in a sub-directory).
  const top = path.resolve((git(root, ['rev-parse', '--show-toplevel'], { allowFail: true }) || root).trim());
  const target = path.resolve(args.path || path.join(path.dirname(top), `${path.basename(top)}-oracle-${name}`));
  if (args.clean) {
    git(root, ['worktree', 'remove', '--force', target], { allowFail: true });
    print(`${OK} isolate: removed worktree ${target} (branch oracle/${name} kept)`);
    return 0;
  }
  if (fs.existsSync(target)) { print(`${FAIL} isolate: ${target} already exists (use --clean first)`); return 1; }
  const specDirty = dirtyFiles(root).filter((f) => { const c = classify(cfg, f); return c.spec || c.contract || c.pageObject || c.testSupport; });
  if (specDirty.length) print(yellow(`  warning: uncommitted spec/contract/test-support changes will not be in the worktree: ${specDirty.join(', ')}`));
  const prefix = repoPrefix(root);
  const branch = `oracle/${name}`;
  git(root, ['worktree', 'add', '--no-checkout', '-b', branch, target, 'HEAD']);
  git(target, ['sparse-checkout', 'init', '--no-cone']);
  git(target, ['sparse-checkout', 'set', '--no-cone', ...sparsePatterns(cfg, prefix)]);
  git(target, ['checkout', branch]);
  const projectInTarget = path.join(target, ...prefix.split('/').filter(Boolean));
  // Verify: nothing that is implementation-only made it into the worktree.
  const wcfg = loadConfig(projectInTarget);
  const leaked = listFiles(projectInTarget).filter((f) => {
    const c = classify(wcfg, f);
    return !(c.spec || c.contract || c.test || c.testSupport || c.pageObject || c.readable || c.thirdParty);
  });
  print(`${leaked.length ? FAIL : OK} isolate: worktree ${projectInTarget} on branch ${branch}`);
  if (leaked.length) { print(red(`  ${leaked.length} implementation file(s) present (check paths config):`)); for (const f of leaked.slice(0, 20)) print(`    ${f}`); return 1; }
  print(dim('  Next: open a NEW agent session in that folder and run the oracle-tests skill as the test author.'));
  print(dim(`  When done: commit there, then in the main tree: git merge --no-ff ${branch}`));
  print(dim(`  Cleanup:   node .spec-oracle/bin/spec-oracle.mjs isolate --name ${name} --clean`));
  return 0;
}
