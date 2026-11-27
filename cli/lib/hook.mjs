import { relToRoot, matchAny, toPosix } from './paths.mjs';
import { classify, isLockedTest } from './config.mjs';

const READ_TOOLS = new Set(['Read', 'NotebookRead']);
const SEARCH_TOOLS = new Set(['Grep']);
const LIST_TOOLS = new Set(['Glob', 'LS']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const ESCAPE_TOOLS = new Set(['Agent', 'Task', 'WebFetch', 'WebSearch']);

/** Map agent_type (possibly "plugin:name") to a role from cfg.roles. */
export function roleFor(cfg, agentType) {
  if (!agentType) return null;
  const name = String(agentType).split(':').pop();
  return cfg.roles[name] || null;
}

function pathOf(input) {
  return input.file_path ?? input.notebook_path ?? input.path ?? null;
}

const deny = (reason) => ({ decision: 'deny', reason });
const allow = () => ({ decision: 'allow' });

/** Test author: may read spec, contract, tests, test support, page objects, readable config, third-party code. */
function readableForAuthor(cfg, rel) {
  if (rel === null) return true; // outside the project (skill references, docs)
  const c = classify(cfg, rel);
  if (c.hidden) return false;
  if (c.spec || c.contract || c.test || c.testSupport || c.pageObject || c.readable || c.thirdParty) return true;
  if (cfg.isolation.default === 'allow' && !c.implementation) return true;
  return false;
}

export function decideGuard(cfg, tool, input) {
  const root = cfg.root;
  if (SHELL_TOOLS.has(tool)) return deny('spec-oracle isolation: the test author has no shell. The orchestrator runs tests and reports results.');
  if (tool.startsWith('mcp__')) {
    return cfg.isolation.allowTools.includes(tool) ? allow() : deny(`spec-oracle isolation: tool ${tool} is not available to the test author.`);
  }
  if (READ_TOOLS.has(tool)) {
    const rel = relToRoot(root, pathOf(input));
    if (readableForAuthor(cfg, rel)) return allow();
    return deny(`spec-oracle isolation: "${rel}" is implementation (or a report). The test author works only from the spec, the contract and test support. Derive expected values from the spec's example tables. If the contract is unclear, stop and report what is missing.`);
  }
  if (SEARCH_TOOLS.has(tool)) {
    const p = pathOf(input);
    const rel = relToRoot(root, p ?? root);
    if (rel === null) return allow();
    if (rel === '') return deny('spec-oracle isolation: Grep over the whole project would read implementation. Pass `path` set to a spec, test, contract or page-object directory.');
    if (readableForAuthor(cfg, rel)) return allow();
    return deny(`spec-oracle isolation: Grep in "${rel}" would read implementation. Search spec, test, contract or page-object paths only.`);
  }
  if (LIST_TOOLS.has(tool)) return allow(); // file names only
  if (ESCAPE_TOOLS.has(tool)) return deny(`spec-oracle isolation: ${tool} is not available to the test author (it could reach the implementation indirectly). Work from the spec, the contract and test support.`);
  if (WRITE_TOOLS.has(tool)) {
    const rel = relToRoot(root, pathOf(input));
    if (rel === null) return deny('spec-oracle isolation: the test author writes only inside the project test folders.');
    const c = classify(cfg, rel);
    if (!c.hidden && !c.spec && !c.pageObject && (isLockedTest(cfg, rel) || c.testSupport)) return allow();
    return deny(`spec-oracle isolation: the test author may write only test files and test support, not "${rel}". Page objects belong to the pom-author; specs belong to the orchestrator.`);
  }
  return allow();
}

const WRITE_SHELL = /(?:^|[\s;&|])(?:>>?|tee\b|sed\s+-i|perl\s+-p?i|rm\b|mv\b|cp\b|truncate\b|git\s+(?:checkout|restore|rm|mv)\b|Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item)/;

export function decideLock(cfg, tool, input) {
  const root = cfg.root;
  if (WRITE_TOOLS.has(tool)) {
    const rel = relToRoot(root, pathOf(input));
    if (rel !== null && isLockedTest(cfg, rel)) {
      return deny(`spec-oracle lock: "${rel}" is a locked test. Make it pass by changing production code. If the test contradicts the spec or looks wrong, stop and report: criterion ID, input, expected per spec, actual, and why.`);
    }
    return allow();
  }
  if (SHELL_TOOLS.has(tool)) {
    const cmd = String(input.command ?? '');
    if (!WRITE_SHELL.test(cmd)) return allow();
    const tokens = cmd.split(/[\s;&|<>"'`()]+/).filter((t) => /[./\\]/.test(t));
    for (const t of tokens) {
      const rel = relToRoot(root, t);
      if (rel && isLockedTest(cfg, rel)) return deny(`spec-oracle lock: this command would modify the locked test "${rel}". Change production code instead, or report the test as wrong.`);
    }
    return allow();
  }
  return allow();
}

export function decideReadonly(cfg, tool, input = {}) {
  if (!WRITE_TOOLS.has(tool)) return allow();
  const rel = relToRoot(cfg.root, pathOf(input));
  const out = toPosix(cfg.outDir).replace(/\/+$/, '');
  if (rel && (rel === out || rel.startsWith(`${out}/`))) return allow(); // reports only
  return deny(`spec-oracle: the test auditor is read-only. Write findings to ${out}/ instead of editing code or tests.`);
}

export function decide(cfg, role, tool, input) {
  if (role === 'guard') return decideGuard(cfg, tool, input || {});
  if (role === 'lock') return decideLock(cfg, tool, input || {});
  if (role === 'readonly') return decideReadonly(cfg, tool, input || {});
  return allow();
}

export function hookOutput(result) {
  if (result.decision !== 'deny') return '';
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: result.reason } });
}

export { matchAny };
