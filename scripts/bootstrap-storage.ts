import { ensureBuckets } from '@/lib/storage/bootstrap';

/**
 * Creates the two buckets. Object Lock can only be enabled at bucket creation,
 * so this must run before the first upload — after that it is too late and the
 * bucket has to be recreated.
 */
async function main(): Promise<void> {
  const states = await ensureBuckets();
  for (const state of states) {
    const lock =
      state.objectLock === 'NONE'
        ? 'no object lock (tamper-demo bucket)'
        : `Object Lock ${state.objectLock}, ${state.retentionYears}y retention`;
    console.log(`  ${state.bucket}: ${lock}`);
  }

  const primary = states[0];
  if (!primary || primary.objectLock !== 'COMPLIANCE') {
    throw new Error(
      'primary bucket is not in COMPLIANCE mode — object lock cannot be added later, ' +
        'so the bucket must be deleted and recreated',
    );
  }
  console.log('storage ready');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
