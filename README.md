# SAKSHYA

**Secure digital document management for legal and investigation records.**

Smart India Hackathon 2026 · problem statement **SIH26190** · Ministry of Home
Affairs / NCRB.

---

## What this is

A case document vault in which every legal document becomes a **verifiable
evidence object**: an immutable original, a cryptographic fingerprint, a
complete custody chain, a tamper-evident audit log, and permission-aware AI
search across exactly the documents you are authorised to see.

The claim a system like this has to survive is made in a courtroom, months
later: *is this the same document that was filed, who has touched it since, and
can you prove it?* SAKSHYA is built so those questions have arithmetic answers
rather than administrative ones.

## How the guarantees are made structural

Most of this system's promises are enforced by Postgres and MinIO, not by
application code, because application code can be bypassed and a schema cannot.

**The storage key is the fingerprint.** An object lives at
`originals/<sha[0:2]>/<sha[2:4]>/<sha256>`, and a database CHECK constraint
refuses any row whose key does not derive from its own hash. A changed byte
produces a different hash, therefore a different key, therefore a different
object. Tampering is not forbidden; it is unrepresentable.

**Nothing that records the past can be edited.** `document_versions`,
`audit_events`, `custody_events` and `merkle_checkpoints` carry triggers that
raise on `UPDATE`, `DELETE` and `TRUNCATE`. A correction is a new version with
a mandatory `change_reason`, which the schema also enforces.

**An audit event cannot commit alone.** `audit_events.outbox_id` is `NOT NULL`
and foreign-keyed to the transactional outbox, so there is no way to record an
access without the event that publishes it landing in the same transaction.

**The primary bucket is Object Lock, COMPLIANCE mode.** Not governance mode —
compliance means the retention cannot be shortened or overridden by anyone,
including the root credential.

You can verify all of the above yourself; see *Proving it* below.

## Running it

Requires Docker and pnpm.

```bash
cp .env.example .env.local          # then set AUTH_SECRET: openssl rand -base64 32
docker compose up -d                # web, worker, postgres, minio, ai, ollama
pnpm install
pnpm setup                          # migrations + buckets (Object Lock enabled here)
pnpm ai:pull                        # ~3 GB of models; needed for search and the assistant
```

Then <http://localhost:3000>, and <http://localhost:3000/api/health> for a
per-dependency report.

For local development against the containerised services:

```bash
docker compose up -d postgres minio ai ollama
pnpm dev                            # app on :3000
pnpm worker:dev                     # jobs, in a second terminal
```

The worker is a separate process by design. Work started inside a request
handler dies when the response is sent, which for OCR of a long scan means the
document silently never becomes searchable.

### There is no "runs without Docker" mode

An earlier prototype in this repository (kept at `legacy/`) could fail over to
local files when Postgres was unavailable. That was dropped deliberately: a
file-backed tier cannot commit an audit row in the same transaction as the
access it describes, so the fallback would have been a demo that quietly stopped
proving the thing being demonstrated.

## Proving it

```bash
pnpm test              # policy matrix and crypto unit tests
pnpm verify:all        # re-reads every stored object and recomputes its hash
pnpm demo:seed         # one realistic case, 4 users, 3 organisations
pnpm demo:tamper       # prevention and detection, side by side
```

`demo:tamper` runs two attacks. Against the primary bucket it tries to overwrite
a locked object directly in MinIO, bypassing the application entirely — and
MinIO refuses, because compliance-mode Object Lock binds the administrator too.
Against a deliberately unlocked bucket it forces the same overwrite, and
`/api/verify` returns `HASH_MISMATCH` along with the custody event that last
touched the object. Prevented, and detected.

Integrity is reported as a **deterministic state**, never a score: `VERIFIED`,
or one of `HASH_MISMATCH`, `CUSTODY_GAP`, `CHECKPOINT_INVALID`,
`OBJECT_MISSING`. A percentage would imply the answer is a matter of degree.

## Documentation

- [`SPEC.md`](SPEC.md) — the full specification and build order
- [`CLAUDE.md`](CLAUDE.md) — the eight invariants and the command reference
