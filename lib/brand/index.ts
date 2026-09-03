/**
 * The product name, as shown to people.
 *
 * Display only. It is deliberately not wired to anything the system depends on
 * — environment variables, bucket and database names, the Keycloak realm and
 * client ids, the checkpoint key id, and the `sakshya-checkpoint:v1` statement
 * that every signature is computed over all keep their existing values. That
 * last one especially: the signed statement is part of the cryptographic
 * record, and renaming it would invalidate every checkpoint already signed.
 *
 * So this changes what a reader sees, and nothing a verifier checks.
 */
export const PRODUCT_NAME = 'RAKSHAK';

/** Used in the browser tab and as the page title. */
export const PRODUCT_TITLE = `${PRODUCT_NAME} — Evidence Custody`;

export const PRODUCT_TAGLINE = 'Evidence custody and case records';
