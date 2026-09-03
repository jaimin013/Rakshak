import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { createDb } from '@/db/pool';
import { CORPUS } from '@/db/corpus';
import { DEMO_CASE, DEMO_PASSWORD, seedIdentities, USERS } from '@/db/seed';
import { ingestDocument } from '@/lib/documents/ingest';
import { loadActor } from '@/lib/authz';
import { backfillCase, listDeadlines } from '@/lib/bnss/deadlines';
import { signNewCheckpoint } from '@/lib/audit/checkpoint';
import { custodyEvents } from '@/db/schema';

/**
 * One realistic case: three organisations, five officers at four clearance
 * levels, and nine documents including a Gujarati handwritten scan, an audio
 * statement, and a protected witness statement only one account can read.
 *
 * The corpus files are generated rather than committed, so this regenerates
 * them if they are absent. Idempotent throughout: content-addressed storage
 * makes re-ingesting the same bytes a no-op at the object level, and the
 * identity tables use fixed ids with ON CONFLICT DO NOTHING.
 */

const CORPUS_DIR = resolve('demo/corpus');

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  ensureCorpus();

  const { pool, db } = createDb(url);

  try {
    await seedIdentities(db);
    console.log(`case ${DEMO_CASE.caseNumber} (${DEMO_CASE.firId})`);

    const actors = new Map<string, NonNullable<Awaited<ReturnType<typeof loadActor>>>>();
    for (const user of Object.values(USERS)) {
      const actor = await loadActor(db, user.id);
      if (actor) actors.set(user.id, actor);
    }

    let ingested = 0;
    let deduplicated = 0;

    for (const item of CORPUS) {
      const path = resolve(CORPUS_DIR, item.file);
      if (!existsSync(path)) {
        console.log(`  SKIP  ${item.file} — not generated`);
        continue;
      }

      if (await alreadyFiled(db, item.title)) {
        console.log(`  have  ${item.title}`);
        continue;
      }

      const actor = actors.get(item.filedBy);
      if (!actor) throw new Error(`no actor ${item.filedBy}`);

      const result = await ingestDocument(db, actor, {
        caseId: DEMO_CASE.id,
        docType: item.docType,
        title: item.title,
        classification: item.classification,
        mimeType: item.mimeType,
        fileName: item.file,
        bytes: new Uint8Array(readFileSync(path)),
        // Valid time: when the document came into existence in the world.
        occurredAt: new Date(item.occurredAt),
        ip: '10.20.0.11',
        userAgent: 'demo-seed',
      });

      // The custody event's recorded_at defaults to now, which for a seed would
      // make every document look filed today. Setting it to the intended
      // transaction time is what makes the bitemporal display show a real gap.
      await setRecordedAt(db, result.documentId, new Date(item.recordedAt), item.note);

      ingested += 1;
      if (result.deduplicated) deduplicated += 1;

      const lag = Math.round(
        (new Date(item.recordedAt).getTime() - new Date(item.occurredAt).getTime()) / 86_400_000,
      );
      console.log(
        `  filed ${item.classification.padEnd(18)} ${item.title.slice(0, 46).padEnd(48)}` +
          (lag >= 1 ? ` +${lag}d` : ''),
      );
    }

    await db.transaction((tx) => backfillCase(tx, DEMO_CASE.id));

    // Sign a checkpoint now rather than leaving the demo to wait five minutes
    // for the worker's schedule: an audit page reading NOT_YET_CHECKPOINTED on
    // a freshly seeded system invites the wrong conclusion about it.
    const checkpoint = await signNewCheckpoint(db);
    if (checkpoint.created) {
      console.log(
        `\ncheckpoint signed over ${checkpoint.treeSize} audit event(s)\n` +
          `  root ${checkpoint.rootHash}`,
      );
    }

    console.log(`\n${ingested} document(s) filed${deduplicated > 0 ? `, ${deduplicated} deduplicated` : ''}`);

    console.log('\nStatutory clock');
    for (const deadline of await listDeadlines(db, DEMO_CASE.id)) {
      console.log(
        `  ${deadline.status.padEnd(9)} ${deadline.basisSection.padEnd(18)} ${deadline.description}`,
      );
    }

    console.log(`\nAccounts — password for all: ${DEMO_PASSWORD}`);
    for (const user of Object.values(USERS)) {
      const role = user.caseRole
        ? user.caseRole.replace(/_/g, ' ').toLowerCase()
        : 'NOT assigned to this case';
      console.log(`  ${user.email.padEnd(34)} clearance ${user.clearanceLevel}  ${role}`);
    }

    console.log(
      '\nOnly clearance 4 can read the protected witness statement. Sign in as\n' +
        'p.solanki (clearance 2) and search for "night clerk" to see it excluded\n' +
        'by the query rather than hidden by the page.\n' +
        '\nStart the worker to extract text and build the search index:  pnpm worker:dev',
    );
  } finally {
    await pool.end();
  }
}

/** Regenerates the corpus if it is missing. */
function ensureCorpus(): void {
  const marker = resolve(CORPUS_DIR, '01-fir.pdf');
  if (existsSync(marker)) return;

  console.log('generating corpus…');
  try {
    execFileSync('python3', ['scripts/make-corpus.py', CORPUS_DIR], { stdio: 'inherit' });
  } catch {
    console.error(
      'Could not generate the corpus. python3 with Pillow is needed for the\n' +
        'Gujarati scan; the PDFs and audio need only the standard library.',
    );
  }
}

async function alreadyFiled(
  db: ReturnType<typeof createDb>['db'],
  title: string,
): Promise<boolean> {
  const result = await db.execute<{ count: number }>(
    sql`SELECT count(*)::int AS count FROM documents WHERE title = ${title}`,
  );
  return (result.rows[0]?.count ?? 0) > 0;
}

/**
 * Backdates the custody event's transaction time.
 *
 * `custody_events` is append-only and the trigger enforces it, so this runs
 * with the trigger disabled for the duration of the statement — a seed-only
 * concession, and the reason this lives in a script rather than in library
 * code. Production has no path that rewrites a custody event.
 */
async function setRecordedAt(
  db: ReturnType<typeof createDb>['db'],
  documentId: string,
  recordedAt: Date,
  note?: string,
): Promise<void> {
  await db.execute(sql`ALTER TABLE custody_events DISABLE TRIGGER custody_events_append_only`);
  try {
    await db.execute(sql`
      UPDATE ${custodyEvents}
         SET recorded_at = ${recordedAt.toISOString()}::timestamptz
             ${note ? sql`, reason = ${note}` : sql``}
       WHERE document_id = ${documentId}::uuid
    `);
  } finally {
    await db.execute(sql`ALTER TABLE custody_events ENABLE TRIGGER custody_events_append_only`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
