import { spawnSync } from 'node:child_process';

function quote(s) {
  return /[\s"'&|<>^()]/.test(s) ? `"${String(s).replace(/"/g, '\\"')}"` : String(s);
}

/** Substitute {placeholders}. Arrays are joined with spaces (quoted) unless the key ends with "Comma". */
export function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (m, k) => {
    if (!(k in vars)) return m;
    const v = vars[k];
    if (Array.isArray(v)) return k.endsWith('Comma') ? v.join(',') : v.map(quote).join(' ');
    return String(v);
  });
}

/** Run a shell command from the project root. Never throws on non-zero exit. */
export function run(command, { cwd, env = {}, echo = false, timeoutMs = 60 * 60 * 1000 } = {}) {
  if (echo) process.stderr.write(`$ ${command}\n`);
  const r = spawnSync(command, {
    cwd, shell: true, encoding: 'utf8', env: { ...process.env, ...env },
    maxBuffer: 512 * 1024 * 1024, timeout: timeoutMs, windowsHide: true,
  });
  return { status: r.status ?? (r.error ? 1 : 0), stdout: r.stdout || '', stderr: r.stderr || '', error: r.error };
}

export function tail(s, n = 40) {
  const lines = String(s).trimEnd().split(/\r?\n/);
  return lines.slice(-n).join('\n');
}
