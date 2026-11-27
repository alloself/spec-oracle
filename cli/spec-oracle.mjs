#!/usr/bin/env node
// spec-oracle: stack-agnostic gates for tests that verify the spec, not the implementation.
// Zero dependencies. Node >= 18. Run from the project root (or any subfolder).

import { findRoot, loadConfig } from './lib/config.mjs';
import { cmdRedCheck } from './lib/cmd-redcheck.mjs';
import { cmdTrace } from './lib/cmd-trace.mjs';
import { cmdLint } from './lib/cmd-lint.mjs';
import { cmdMutate, cmdChanged } from './lib/cmd-mutate.mjs';
import { cmdSnapshot, cmdVerifyLocked } from './lib/cmd-lock.mjs';
import { cmdIsolate } from './lib/cmd-isolate.mjs';
import { cmdHook } from './lib/cmd-hook.mjs';
import { cmdDetect, cmdDoctor, cmdInstall } from './lib/cmd-setup.mjs';

const HELP = `spec-oracle <command> [options]

Setup
  detect [--write] [--force] [--json]   Detect stacks/spec source; propose or write .spec-oracle/config.json
  doctor [--run]                        Validate config (and run one test file per suite with --run)
  install [--git-hook] [--ci github|gitlab]   Vendor this CLI into .spec-oracle/bin (+ pre-commit hook, CI template)

Slice cycle
  red-check --suite S --ids A,B [--expect red|green] [--files f1,f2] [--junit report.xml] [--accept assertion|any-failure]
  snapshot-tests                        Record hashes of locked test files (right after the red check)
  verify-locked                         Fail if any locked test file was added, changed or deleted since the snapshot
  lint-tests [--changed|--staged [--base REF]|--files a,b] [--severity error|warn|info] [--json] [--all] [--no-fail]
  mutate [--base REF] [--threshold N] [--files a,b] [--whole]   Mutation gate on changed production lines (--whole: entire files, for audits)
  trace [--ids A,B] [--strict] [--junit r1.xml,r2.xml] [--json] [--all]   Criteria ↔ tests matrix

Isolation
  isolate --name SLICE [--path DIR] [--clean]   Sparse worktree with only spec/contract/tests (for agents without hooks)
  hook [guard|lock|readonly]            PreToolUse hook (reads Claude Code hook JSON on stdin)

Utilities
  changed [--sources] [--format files|lines|stryker|json] [--base REF]
`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) { args[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { args[key] = next; i++; } else args[key] = true;
    } else args._.push(a);
  }
  return args;
}

const BOOL_FLAGS = new Set(['write', 'force', 'json', 'run', 'git-hook', 'changed', 'staged', 'all', 'no-fail', 'strict', 'clean', 'sources', 'quiet', 'no-linter', 'audit', 'no-run', 'whole']);

function main() {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);
  // boolean flags never swallow the next positional
  for (const k of Object.keys(args)) {
    if (BOOL_FLAGS.has(k) && typeof args[k] === 'string') { args._.push(args[k]); args[k] = true; }
  }
  const cmd = args._[0];
  if (!cmd || cmd === 'help' || args.help) { process.stdout.write(HELP); return 0; }
  if (cmd === 'hook') return cmdHook(args);
  const root = findRoot(args.root || process.cwd());
  switch (cmd) {
    case 'detect': return cmdDetect(root, args);
    case 'install': return cmdInstall(root, args);
    case 'doctor': return cmdDoctor(loadConfig(root), args);
    case 'red-check': return cmdRedCheck(loadConfig(root, { required: true }), args);
    case 'snapshot-tests': return cmdSnapshot(loadConfig(root));
    case 'verify-locked': return cmdVerifyLocked(loadConfig(root));
    case 'lint-tests': return cmdLint(loadConfig(root), args);
    case 'mutate': return cmdMutate(loadConfig(root, { required: true }), args);
    case 'trace': return cmdTrace(loadConfig(root), args);
    case 'isolate': return cmdIsolate(loadConfig(root), args);
    case 'changed': return cmdChanged(loadConfig(root), args);
    default:
      process.stderr.write(`Unknown command "${cmd}".\n\n${HELP}`);
      return 2;
  }
}

try {
  process.exitCode = main();
} catch (e) {
  process.stderr.write(`spec-oracle: ${e.message}\n`);
  process.exitCode = 1;
}
