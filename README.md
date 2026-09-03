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

**The primary bucket is Object Lock, COMPLIANCE mode, and every read is pinned
to a stored version id.** The second half is the part that is easy to get wrong.
Object Lock protects a *version*, not a key, and versioning is a precondition of
enabling it — so a `PUT` to a locked key is never refused. It creates a new
current version, and a `DELETE` adds a delete marker. Neither destroys the
retained original, so the bucket policy looks correct while a system that reads
"the latest object at this key" quietly serves the attacker's bytes.

SAKSHYA records the S3 version id of every object in
`document_versions.object_version_id` and reads that exact version. What
compliance mode genuinely refuses — proven by `pnpm demo:tamper` — is deleting
the retained version itself, and that refusal binds the root credential too.

You can verify all of the above yourself; see *Proving it* below.

## Running it

Requires Docker and pnpm.

```bash
cp .env.example .env.local          # then set AUTH_SECRET: openssl rand -base64 32
docker compose up -d                # web, worker, postgres, minio, ai, ollama, keycloak
pnpm install
pnpm setup                          # migrations + signing key + buckets
pnpm keys:install                   # copy the signing key into the containers
pnpm ai:pull                        # ~3 GB of models; needed for search and the assistant
```

Then <http://localhost:3000>, and <http://localhost:3000/api/health> for a
per-dependency report.

`keys:install` is a separate, deliberate step. The checkpoint signing key is
never generated inside a container, because a key that appears on its own also
reappears on its own when a volume is empty — and every checkpoint signed with
the previous one then stops verifying, with nothing to explain why. It is
created once on the host and installed explicitly. Verification degrades
honestly without it: the hash comparison still runs and the response says the
signature cannot be checked here, rather than failing. Sign in through Keycloak with any seeded account
(`m.vasavada` / `sakshya-demo`); its admin console is on <http://localhost:8081>.

### Running it on a network

By default everything is `localhost` and needs no configuration. To make it
reachable from other machines:

```bash
pnpm host:set                  # detect this machine's LAN address
pnpm host:set 192.168.1.10     # or name one
pnpm host:set sakshya.lan      # or a hostname the network resolves
```

That writes `SAKSHYA_HOST` to `.env`, recreates the two browser-facing
containers, and updates Keycloak's registered redirect URIs — which cannot be
inferred at realm-import time, and which Keycloak is right to insist on, since
that check is what stops an attacker having an authorisation code redirected to
themselves. Existing entries are kept, so the demo keeps working on `localhost`
as well.

Two addresses have to agree or single sign-on fails: Keycloak stamps `iss` into
every token from its own hostname, and the application validates it against the
issuer it was configured with. Both derive from `SAKSHYA_HOST`, and
`/api/health` reports them side by side with a `consistent` flag — because an
issuer mismatch otherwise surfaces as `unexpected iss (issuer) response
parameter value`, which reads like a code fault rather than a hostname.

**Only two ports are published to the network**: the application on 3000 and
Keycloak on 8081. Postgres, MinIO, Ollama and the OCR sidecar bind to loopback
only. They hold the evidence and the credentials, nothing off the host needs to
reach them, and every document byte already streams through the application so
that it can be authorised and recorded (invariant 3). Exposing Postgres to a
police LAN with a demo password would undo that in one line.

### Identity and authorisation are separate

Keycloak answers *who is this*. SAKSHYA answers *what may they see*, and never
delegates the second question. Clearance, case membership and account status are
read from the database on every request, so revoking access takes effect on the
next request rather than when a token expires — and `case_members` is the record
a court would be shown, not a claim inside a JWT nobody kept.

A Keycloak account with no matching SAKSHYA user is refused rather than created,
and the refusal is audited: an identity provider must not be able to conjure a
user into the evidence system.

Set `AUTH_PROVIDER=credentials` to work locally without Keycloak running. The
deployed configuration does not fall back on its own — silently degrading to
password authentication when SSO is unreachable turns an outage into a bypass.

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
pnpm db:test:setup     # once — tests run on their own database, see below
pnpm test              # policy matrix, crypto, chunking and pipeline unit tests
pnpm verify:all        # re-reads every stored object and recomputes its hash
pnpm reindex           # repairs anything stored but not searchable
pnpm search:explain    # prints the query plan showing permissions inside the scan
pnpm demo:seed         # one realistic case, 4 users, 3 organisations
pnpm demo:tamper       # prevention and detection, side by side
```

`demo:seed` builds one realistic case: three organisations, five officers across
four clearance levels, and nine documents — an FIR, three witness statements
(one a handwritten Gujarati scan, one an audio recording), two forensic reports,
a site inspection report, a charge sheet draft, and a `PROTECTED_WITNESS`
statement only the investigating officer can read. The files are generated by
`scripts/make-corpus.py` rather than committed, so the repository carries no
binaries and the corpus is reproducible from its text.

They are real files, and the pipeline treats them as such: the PDFs are read
from their text layer, the Gujarati scan goes through Tesseract, and the audio
is reported as having no text layer rather than spinning forever on a
transcription that does not exist. An English query — *"watchman at the east
gate saw a vehicle with a muddy number plate"* — retrieves the Gujarati
statement as its first result.

Filing the charge sheet draft marks the BNSS s. 187(3) deadline satisfied
automatically, which is visible on the case's statutory clock.

Tests run against a separate `sakshya_test` database. That is not tidiness: the
integration fixtures insert into append-only tables whose triggers refuse
DELETE, so a fixture cannot be cleaned up. Sharing the demo database would leave
them behind permanently as `OBJECT_MISSING`, and `verify:all` would report
integrity failures on a perfectly healthy system.

`demo:tamper` attacks the vault directly with the root credential, bypassing the
application entirely.

Against the primary bucket it PUTs a forged object at a locked key, deletes the
key, and then tries to delete the pinned version. The first two *succeed* and
accomplish nothing — they only add a new version and a delete marker, while the
application, reading its pinned version, still returns the original bytes. The
third is refused outright: `Object is WORM protected and cannot be overwritten`.
The drill prints what an unpinned read would have returned at each step, which
is where a system that trusted the bucket policy alone would have failed.

Against a deliberately unlocked bucket the same overwrite genuinely replaces the
bytes, and verification reports `HASH_MISMATCH`. Prevented, and detected.

Integrity is reported as a **deterministic state**, never a score: `VERIFIED`,
or one of `HASH_MISMATCH`, `CUSTODY_GAP`, `CHECKPOINT_INVALID`,
`OBJECT_MISSING`. A percentage would imply the answer is a matter of degree.

## Documentation

- [`SPEC.md`](SPEC.md) — the full specification and build order
- [`CLAUDE.md`](CLAUDE.md) — the eight invariants and the command reference
