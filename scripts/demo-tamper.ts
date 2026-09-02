import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { createDb } from '@/db/pool';
import { documentVersions, documents } from '@/db/schema';
import { s3 } from '@/lib/storage/client';
import { getOriginalBytes } from '@/lib/storage/cas';
import { env } from '@/lib/env';

/**
 * The tamper drill.
 *
 * Every attack here bypasses the application entirely and uses the root
 * storage credential — the strongest attacker this system claims to withstand.
 *
 * PREVENTION, and the subtlety that matters
 * -----------------------------------------
 * Object Lock protects a *version*, not a key. Versioning is a precondition of
 * Object Lock, so a PUT to a locked key is never refused: it succeeds and
 * creates a NEW current version. A DELETE likewise succeeds, adding a delete
 * marker. Neither destroys the retained original.
 *
 * This is the trap. A system that reads "the latest object at this key" would
 * now serve the attacker's bytes, and would report the original as missing —
 * while its operators believed Object Lock was protecting them, because the
 * lock configuration is right there in the bucket policy.
 *
 * SAKSHYA pins the S3 version id of every stored object in
 * `document_versions.object_version_id` and reads that exact version. So the
 * attacker's PUT and DELETE both succeed and both accomplish nothing. What
 * compliance mode genuinely refuses — and this drill proves it — is deleting
 * the pinned version itself. That is the guarantee the design rests on.
 *
 * DETECTION
 * ---------
 * Against a deliberately unlocked bucket, the same overwrite really does
 * replace the bytes, and verification reports HASH_MISMATCH. This models
 * storage the operator does not control, or a lock that was never configured.
 *
 * Prevented, and detected. A system with only the second relies on someone
 * reading a report; a system claiming only the first has nothing to say about
 * storage outside its own bucket.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { pool, db } = createDb(url);
  const config = env();

  try {
    const [target] = await db
      .select({
        versionId: documentVersions.id,
        title: documents.title,
        sha256: documentVersions.sha256,
        objectKey: documentVersions.objectKey,
        objectVersionId: documentVersions.objectVersionId,
      })
      .from(documentVersions)
      .innerJoin(documents, eq(documentVersions.documentId, documents.id))
      .limit(1);

    if (!target) {
      console.error('No documents stored. Run `pnpm demo:seed` first.');
      process.exit(1);
    }

    const forged = new TextEncoder().encode(
      '%PDF-1.7\n% This content was substituted for the original.\n%%EOF\n',
    );

    header('Target');
    console.log(`  ${target.title}`);
    console.log(`  recorded sha256  ${target.sha256}`);
    console.log(`  object key       ${target.objectKey}`);

    header(`1. PREVENTION — attacking ${config.S3_BUCKET} (Object Lock, COMPLIANCE)`);
    console.log('  Using the root credential against MinIO directly, not through the app.');
    console.log(`  Pinned version: ${target.objectVersionId}\n`);

    console.log('  a. PUT a forged object at the same key');
    const overwrite = await attempt(() =>
      s3().send(
        new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: target.objectKey, Body: forged }),
      ),
    );
    console.log(
      overwrite.ok
        ? '     SUCCEEDED — but this created a NEW version; the retained one is untouched.'
        : `     REFUSED — ${overwrite.message}`,
    );

    console.log('\n  b. DELETE the key');
    const deletion = await attempt(() =>
      s3().send(new DeleteObjectCommand({ Bucket: config.S3_BUCKET, Key: target.objectKey })),
    );
    console.log(
      deletion.ok
        ? '     SUCCEEDED — but this only added a delete marker; nothing was destroyed.'
        : `     REFUSED — ${deletion.message}`,
    );

    console.log('\n  c. DELETE the pinned version itself — the attack that would actually work');
    const versionDeletion = await attempt(() =>
      s3().send(
        new DeleteObjectCommand({
          Bucket: config.S3_BUCKET,
          Key: target.objectKey,
          VersionId: target.objectVersionId,
        }),
      ),
    );
    console.log(
      versionDeletion.ok
        ? '     SUCCEEDED — COMPLIANCE retention is NOT in force. This is a failure.'
        : `     REFUSED — ${versionDeletion.message}`,
    );

    console.log('\n  What the application reads back, pinned to the recorded version:');
    const afterAttack = await getOriginalBytes(target.objectKey, target.objectVersionId);
    const actualAfter =
      afterAttack === null ? null : createHash('sha256').update(afterAttack).digest('hex');
    const stillIntact = actualAfter === target.sha256;
    console.log(`     ${actualAfter ?? 'OBJECT_MISSING'}`);
    console.log(
      `     ${stillIntact ? 'VERIFIED — the original bytes, unchanged by any of the above' : 'COMPROMISED'}`,
    );

    console.log('\n  For contrast, what an unpinned read of the same key returns now:');
    const unpinned = await getOriginalBytes(target.objectKey, null);
    console.log(
      `     ${unpinned === null ? 'OBJECT_MISSING (the delete marker shadows it)' : createHash('sha256').update(unpinned).digest('hex')}`,
    );
    console.log('     This is the trap that pinning the version id avoids.');

    header(`2. DETECTION — same overwrite in ${config.S3_DEMO_BUCKET} (no Object Lock)`);
    console.log('  Models storage the operator does not control, or a lock that was never set.\n');

    await s3().send(
      new PutObjectCommand({
        Bucket: config.S3_DEMO_BUCKET,
        Key: target.objectKey,
        Body: forged,
      }),
    );
    console.log('  The write SUCCEEDED — nothing prevented it.\n');

    // The demo bucket is unlocked, so the pinned version can genuinely be replaced
    // there. Reading the key's current version is the point of this half.
    const tampered = await getOriginalBytes(target.objectKey, null, config.S3_DEMO_BUCKET);
    if (!tampered) throw new Error('tampered object could not be read back');
    const actualSha = createHash('sha256').update(tampered).digest('hex');

    console.log(`  expected sha256  ${target.sha256}`);
    console.log(`  actual sha256    ${actualSha}`);
    console.log(`\n  Integrity state: ${actualSha === target.sha256 ? 'VERIFIED' : 'HASH_MISMATCH'}`);
    console.log(
      '\n  Note that the altered bytes now hash to a different value, so they no longer\n' +
        '  belong at this key at all. Content addressing means the substitution is not\n' +
        '  merely detectable after the fact — it is self-announcing.',
    );

    header('Summary');
    console.log(
      `  PREVENTED  Deleting the retained version was ${versionDeletion.ok ? 'ALLOWED — INVESTIGATE' : 'REFUSED by compliance-mode retention'}.`,
    );
    console.log(
      '             The attacker\'s PUT and DELETE both succeeded and both changed nothing,',
    );
    console.log(
      '             because the application reads the pinned version rather than the latest.',
    );
    console.log('  DETECTED   Where no lock exists, the substitution is caught as HASH_MISMATCH.');
  } finally {
    await pool.end();
  }
}

interface Attempt {
  ok: boolean;
  message: string;
}

async function attempt(work: () => Promise<unknown>): Promise<Attempt> {
  try {
    await work();
    return { ok: true, message: '' };
  } catch (error) {
    const err = error as { name?: string; message?: string };
    return { ok: false, message: `${err.name ?? 'Error'}: ${err.message ?? String(error)}` };
  }
}


function header(text: string): void {
  console.log(`\n${text}\n${'─'.repeat(Math.min(text.length, 72))}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
