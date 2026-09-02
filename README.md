# RAKSHAK — Secure Digital Evidence & Legal Intelligence Platform

> Protecting evidence. Connecting justice.

**Smart India Hackathon — problem statement 26190**
*Secure digital document management for legal and investigation documents*

---

## What this is

A working evidence-custody platform for law enforcement, forensic laboratories,
prosecution units and the courts.

The premise is that a file store is not enough. An evidence system has to be able
to answer, months later and in front of a judge: *is this the same document that
was filed, who has touched it, and can that be proved?* RAKSHAK answers those
three questions with real cryptography rather than with metadata that says so.

Every document is fingerprinted with SHA-256 over its exact bytes, signed with an
RSA-2048 key, written write-once to the evidence vault, and anchored on a
hash-linked ledger. Verification re-reads the stored bytes and recomputes the
fingerprint — so if the stored object is altered, verification genuinely fails.
There is a tamper drill built in to demonstrate exactly that.

---

## Running it

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. **That is the whole setup.** No database, no object
store, no network. The platform runs on its local vault tier and every feature —
upload, hashing, signing, verification, tamper detection, redaction, the audit
chain — works fully.

### Running against the full stack

```bash
docker compose up
```

This brings up Postgres and MinIO alongside the application. Metadata moves to
Postgres (real tables, real indexes, real append-only ordering) and evidence
bytes move to MinIO. Nothing about the behaviour changes; the sidebar and the
Infrastructure screen report which tier is live.

**This is the point of the two-tier design.** The demo cannot be broken by a
service that failed to start. If Postgres or MinIO is unreachable, the platform
reports why and fails over to the local vault instead of stopping.

> `pg` and `minio` are deliberately **not** dependencies in `package.json`. They
> are installed only in the Docker image. A plain `npm install` stays lean, and
> the application loads them opportunistically at runtime if they are present.

---

## Demonstration personas

Sign in with any badge below, password `Demo@123`, or use the one-click buttons
on the sign-in screen. The identity switcher in the header changes persona
without signing out.

| Badge | Officer | Role | Clearance |
| --- | --- | --- | --- |
| `IO-204` | Insp. Rajesh Sharma | Investigating officer | CONFIDENTIAL |
| `SUP-101` | SP Vikramaditya Varma | Supervising officer | TOP SECRET |
| `FO-118` | Dr. Ananya Swaminathan | Forensic officer | SECRET |
| `PROS-402` | Adv. Kaviraj Roy | Prosecutor | CONFIDENTIAL |
| `AUD-001` | Col. S. K. Nair (Retd.) | Oversight auditor | TOP SECRET |
| `ADMIN-001` | Devendra Patel | System administrator | No content access |

`ADMIN-001` is the interesting one: a full infrastructure administrator who
cannot read a single line of case evidence. Separation of duty is enforced
server-side, not hidden in the UI.

---

## Demonstration route

1. **Sign in** as `IO-204`. The dashboard figures are read live from the API.
2. **Open** *Operation Safeguard* (`CR-2026-005821`).
3. **Register evidence.** Upload any text file. The pipeline reports what each
   stage actually produced — the real SHA-256, the real signature, the real
   object key and etag, the real ledger block.
4. **Verify** that document. The server re-reads the bytes from the vault and
   recomputes the fingerprint.
5. **Run the tamper drill.** This modifies the stored object directly, bypassing
   the application — the threat model where an attacker reaches the storage
   layer. Verify again: it fails, showing the two divergent hashes. Restore to
   clear it.
6. **Switch to `ADMIN-001`** and open the same document. Denied, with the policy
   rule that produced the denial. The attempt is written to the audit log.
7. **Ask CaseLens** a question. Retrieval runs over the documents that officer is
   cleared to read, and each answer cites the passage and document it came from.
   Note the count of documents excluded for clearance.
8. **Redact** a witness statement. The derivative is a new evidence object with
   its own fingerprint, signature and anchor; the original stays byte-identical
   and still verifies.
9. **Open the audit trail** and verify the chain. Every record is recomputed from
   the genesis block forward.
10. **Open the public portal** at `/verify` and paste a fingerprint. It confirms
    provenance and discloses no content.
11. **Open Infrastructure** to see the live storage tier, the actual public
    signing key and the ledger head.

---

## Architecture

```
src/
  app/
    (app)/            Authenticated screens. Sidebar and header live in the
                      layout, so navigation swaps only the page body.
    (public)/         Sign-in and the public verification portal.
    api/              17 route handlers — the entire data surface.
  components/         UI, grouped by concern.
  lib/
    access-policy.ts  RBAC + clearance rules. Pure, shared by client and server;
                      the server is the authority.
    client/           Typed API client, session, async resource hook.
    server/
      crypto.ts       SHA-256, RSA keypair, sign, verify, chain hashing.
      ledger.ts       Hash-linked anchor chain.
      repository.ts   Domain operations and the intake pipeline.
      caselens.ts     TF-IDF retrieval with citations.
      storage/        Two-tier storage with automatic failover.
```

### Storage tiers

| | Primary | Fallback |
| --- | --- | --- |
| Metadata | PostgreSQL 16 | Local JSON vault |
| Evidence bytes | MinIO (S3, write-once) | Local WORM vault |

Both implement the same interface, so the repository never branches on which is
live. Each is probed with a 1.5-second budget at boot; whichever answers is used.

### What is real, and what is representative

Being precise about this matters more than overclaiming.

**Real:** SHA-256 fingerprints over actual bytes. RSA-2048 signatures via
`node:crypto`, verifiable against the published public key. The audit hash chain.
The ledger's hash linking. The access policy. Tamper detection. Postgres schema,
indexes and queries. MinIO object storage. CaseLens retrieval and its citations.

**Representative:** The permissioned ledger is a local hash-linked adapter with
the Hyperledger Fabric integration surface defined but not deployed — the named
endorsing peers are placeholders. Malware scanning recognises the EICAR test
signature rather than running a full engine. Authentication resolves fixed
personas from a header; production would validate an OIDC token, and
`actingUser()` is the only function that would change.

---

## Verifying the claims

```bash
# Which tier is live, plus the ledger head and certificate
curl localhost:3000/api/status

# The public signing key — verify a signature without trusting this server
curl localhost:3000/api/keys

# Recompute the entire audit chain
curl -X POST localhost:3000/api/audit/verify-chain

# Separation of duty, enforced server-side
curl localhost:3000/api/documents/DOC-RAK-82931 -H 'x-rakshak-user: IO-204'    # 200
curl localhost:3000/api/documents/DOC-RAK-82931 -H 'x-rakshak-user: ADMIN-001' # 403
```

---

## Stack

Next.js 14 (App Router) · TypeScript in `strict` mode · Tailwind CSS ·
Node `crypto` · PostgreSQL 16 · MinIO · Lucide icons.
