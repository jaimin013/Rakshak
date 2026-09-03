import { existsSync, readFileSync } from 'node:fs';

/**
 * Test environment.
 *
 * Loads .env.local so the integration tests can reach the running stack, then
 * redirects them onto a SEPARATE database.
 *
 * That separation is not tidiness. The search and predicate tests insert
 * document_versions with placeholder object keys, and those tables are
 * append-only by design — the triggers refuse DELETE, so a fixture cannot be
 * cleaned up afterwards. Left in the demo database they appear forever as
 * OBJECT_MISSING, and `pnpm verify:all` reports integrity failures on a
 * perfectly healthy system. Found exactly that way: nine real documents
 * verified, five test fixtures reported as missing objects, and a demo that
 * would have opened on a red integrity report.
 *
 * `pnpm db:test:setup` creates and migrates it.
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

const url = process.env.DATABASE_URL;
if (url && !process.env.SAKSHYA_TEST_DB_EXPLICIT) {
  // Same server, different database. Rewriting the path rather than requiring a
  // second variable keeps one source of truth for host, port and credentials.
  process.env.DATABASE_URL = url.replace(/\/([^/?]+)(\?|$)/, '/sakshya_test$2');
}
