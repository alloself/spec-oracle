import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, findRoot } from './config.mjs';
import { decide, hookOutput, roleFor } from './hook.mjs';

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

/**
 * PreToolUse hook entry. Usage:
 *   spec-oracle hook            → role from agent_type (plugin-level hooks)
 *   spec-oracle hook guard|lock|readonly → forced role (agent-level hooks)
 * Always exits 0; a denial is reported through JSON on stdout.
 */
export function cmdHook(args) {
  const raw = readStdin();
  let input = {};
  try { input = raw ? JSON.parse(raw) : {}; } catch { return 0; }
  const forced = args._[1];
  if (!forced && !input.agent_type) return 0; // main session: nothing to enforce, skip loading config
  const start = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  let cfg;
  try {
    cfg = loadConfig(findRoot(start));
  } catch (e) {
    const role0 = forced || (input.agent_type && String(input.agent_type).split(':').pop());
    if (role0 === 'guard' || role0 === 'test-author') {
      process.stdout.write(hookOutput({ decision: 'deny', reason: `spec-oracle isolation: cannot load config (${e.message}); denying to stay isolated.` }));
    }
    return 0;
  }
  const role = forced || roleFor(cfg, input.agent_type);
  if (!role) return 0;
  try {
    const result = decide(cfg, role, input.tool_name || '', input.tool_input || {});
    const out = hookOutput(result);
    if (out) process.stdout.write(out);
    if (process.env.SPEC_ORACLE_HOOK_LOG) {
      fs.appendFileSync(path.resolve(process.env.SPEC_ORACLE_HOOK_LOG), `${JSON.stringify({ at: new Date().toISOString(), role, tool: input.tool_name, input: input.tool_input, result })}\n`);
    }
  } catch (e) {
    if (role === 'guard') process.stdout.write(hookOutput({ decision: 'deny', reason: `spec-oracle isolation error: ${e.message}` }));
  }
  return 0;
}
