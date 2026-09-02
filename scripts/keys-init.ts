import { initSigningKey } from '@/lib/crypto/signing';

/**
 * Creates the checkpoint signing key, once.
 *
 * Kept as an explicit step rather than generated on first use: a key that
 * appears automatically also *reappears* automatically when the old one is
 * missing, and every checkpoint signed with the previous key then stops
 * verifying with no error to explain why.
 */
function main(): void {
  const result = initSigningKey();
  console.log(result.created ? 'created' : 'already present');
  console.log(`  path   ${result.path}`);
  console.log(`  key id ${result.keyId}`);
  if (result.created) {
    console.log(
      '\nBack this up. Losing it makes every checkpoint signed with it unverifiable.\n' +
        'docker-compose mounts it on a named volume for exactly this reason.',
    );
  }
}

main();
