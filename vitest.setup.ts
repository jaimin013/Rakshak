import { existsSync, readFileSync } from 'node:fs';

/**
 * Loads .env.local so the integration tests can reach the running stack.
 * Existing environment variables win, so CI can override without editing files.
 */
for (const file of ['.env.local', '.env']) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (!key || key in process.env) continue;
    process.env[key] = (rawValue ?? '').trim().replace(/^["']|["']$/g, '');
  }
}
