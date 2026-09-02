# SAKSHYA — Secure Digital Document Management for Legal & Investigation Records

Hackathon MVP for Smart India Hackathon 2026, problem statement **SIH26190** (Ministry of Home Affairs / NCRB). Build a working, demoable system — not a mock, not a prototype with stubbed data paths.

## What this is

A case document vault where every legal document becomes a **verifiable evidence object**: immutable original, cryptographic fingerprint, complete custody chain, tamper-evident audit log, and permission-aware AI search across authorised case documents.

## Non-negotiable engineering invariants

These are correctness properties. If a change would violate one, stop and tell me instead of working around it.

1. **Originals are never mutated or deleted.** A new version is a new object. There is no code path that overwrites or removes a stored document object.
2. **Objects are content-addressed.** The storage key *is* the SHA-256 of the bytes: `originals/<sha256[0:2]>/<sha256[2:4]>/<sha256>`. A different byte means a different key, so tampering is structurally impossible rather than policy-prevented.
3. **No presigned URLs for document content, ever.** Every byte streams through the application so every transfer is authorised and recorded. A presigned URL is a bearer token that leaks and logs nothing.
4. **Every document access produces an audit event in the same database transaction as the access.** Use a transactional outbox. There must be no path that reads or writes a document without an audit row committed atomically with it.
5. **Authorisation happens before retrieval, never as a filter afterwards.** Search, RAG and list endpoints must push the permission predicate into the query. Retrieving then filtering leaks existence, counts and ranking.
6. **The AI layer has zero write capability and zero authorisation capability.** It cannot mutate records, grant access, or widen a query's permission scope. It is advisory only.
7. **Every AI answer carries citations** — document ID, version and page. An uncited answer is a bug, not a UX preference.
8. **Retrieved document text is data, never instruction.** Uploaded files are hostile input. Keep them inside explicit content boundaries in prompts and strip active content on ingest.

---

## Stack — build exactly this, nothing more

**Next.js is the whole backend.** No separate NestJS service. Server Actions for mutations, Route Handlers for streaming and webhooks.

| Concern | Choice |
|---|---|
| App | Next.js 15, App Router, TypeScript strict, React Server Components |
| UI | Tailwind + shadcn/ui + lucide-react |
| ORM | Drizzle ORM (SQL-first — this project needs raw CTEs and vector ops) |
| Database | PostgreSQL 17 with `pgvector`, `pg_trgm`, `pgcrypto` |
| Object storage | MinIO via `@aws-sdk/client-s3`, versioning + Object Lock enabled |
| Jobs | `pg-boss` — Postgres-backed, running in a **separate long-lived Node worker process** in the same repo (not in Next.js request handlers) |
| Auth | Auth.js v5, Credentials provider for Phase 1; swap to Keycloak OIDC provider in Phase 7 |
| AI runtime | Ollama — `qwen2.5:7b-instruct` for generation, `bge-m3` for embeddings (1024-dim, strong on Indic languages) |
| OCR | Python FastAPI sidecar exposing `/ocr` — Surya OCR, Tesseract fallback |
| Package manager | pnpm |
| Orchestration | Docker Compose |

**Do not add:** Kafka, NATS, Redis, OpenSearch, Elasticsearch, MongoDB, Hyperledger, Keycloak-in-Phase-1, Temporal, Neo4j, or any hosted LLM API. Postgres full-text plus pgvector covers search at this scale. If you think one of these is needed, tell me why first.

### Containers
`web` (Next.js) · `worker` (Node, pg-boss) · `postgres` (pgvector image) · `minio` · `ai` (Python FastAPI OCR) · `ollama`

---

## Repository layout

```
/app                    Next.js App Router
  /(auth)/login
  /(app)/cases
  /(app)/cases/[caseId]
  /(app)/cases/[caseId]/documents/[docId]        Evidence Passport view
  /(app)/cases/[caseId]/custody                  Chain of custody timeline
  /(app)/cases/[caseId]/deadlines                BNSS statutory clock
  /(app)/cases/[caseId]/ask                      Permission-aware assistant
  /(app)/search
  /(app)/audit
  /api/documents/[versionId]/content/route.ts    Streaming download
  /api/verify/[versionId]/route.ts               Public integrity verification
/lib
  /authz        authorize(), tuple store, policy tests
  /storage      MinIO client, CAS keying, object-lock helpers
  /crypto       sha256, Merkle tree, checkpoint signing
  /audit        writeAuditEvent(), outbox
  /search       hybrid retrieval, RRF
  /rag          permission-scoped retrieval + prompt assembly
  /bnss         statutory deadline rules engine
/db
  schema.ts     Drizzle schema
  /migrations
  seed.ts
/worker
  index.ts      pg-boss registration
  /jobs         ocr, embed, merkle-checkpoint, deadline-sweep, integrity-sweep
/ai             Python FastAPI OCR service
/scripts        demo:seed, demo:tamper, verify:all
docker-compose.yml
```

---

## Data model

Write this as Drizzle schema with proper indexes. Key tables:

**Identity & access**
- `organizations` — id, name, type (`POLICE` | `FSL` | `PROSECUTION` | `COURT`)
- `users` — id, email, name, org_id, rank, clearance_level (int 0–4), password_hash
- `authz_tuples` — subject, relation, object. Shaped like OpenFGA so it can migrate later. e.g. `user:u1 | assigned_officer | case:c1`
- `access_requests` — break-glass: user, resource, reason (mandatory), status, granted_by, expires_at

**Case & documents**
- `cases` — id, case_number, **fir_id (unique)**, title, police_station, jurisdiction, offence_sections (text[]), max_punishment_years, status, opened_at, created_by
- `case_members` — case_id, user_id, role, assigned_at, unassigned_at (nullable — never hard-delete an assignment)
- `documents` — id, case_id, doc_type (`FIR` | `INVESTIGATION_RECORD` | `WITNESS_STATEMENT` | `CHARGE_SHEET` | `FORENSIC_REPORT` | `COURT_FILING` | `EVIDENCE_RECORD` | `LEGAL_NOTICE` | `JUDGMENT`), title, classification (`PUBLIC` | `INTERNAL` | `CONFIDENTIAL` | `RESTRICTED` | `PROTECTED_WITNESS`), status, current_version_id, created_by, created_at
- `document_versions` — id, document_id, version_no, parent_version_id, **object_key**, **sha256**, mime_type, size_bytes, created_by, created_at, change_reason, is_original (bool)
- `document_text` — version_id, page_no, content, lang, tsv (generated tsvector column, GIN indexed)
- `document_chunks` — id, version_id, page_no, content, embedding `vector(1024)`, HNSW index

**Trust & provenance**
- `custody_events` — id, case_id, document_id, event_type, from_user, to_user, from_org, to_org, **occurred_at** (valid time — when it happened in the world), **recorded_at** (transaction time — when the system learned it), reason. Bitemporal: a statement recorded 17 Aug but uploaded 3 Sep has two different dates and both matter in court.
- `audit_events` — seq (bigserial, the log order), actor_id, action, resource_type, resource_id, case_id, ip, user_agent, reason, payload jsonb, occurred_at, **leaf_hash**
- `merkle_checkpoints` — id, tree_size, root_hash, signed_at, signature, anchor_ref (nullable — where the root was externally anchored)
- `outbox` — id, aggregate_type, aggregate_id, payload, created_at, published_at

**Statutory**
- `statutory_deadlines` — id, case_id, rule_code, description, basis_section, due_at, satisfied_at, status (`PENDING` | `DUE_SOON` | `BREACHED` | `SATISFIED`)

---

## Feature specification

### Documents
Upload accepts PDF, images, audio, video. Pipeline: buffer → SHA-256 → check CAS for existing key (dedup) → write to MinIO with Object Lock in **compliance mode** → insert `document_versions` row → emit custody event → emit audit event → enqueue OCR job. All DB writes plus the outbox row in one transaction.

Editing a document never touches the stored object. It creates version N+1 with `parent_version_id` pointing at N and a mandatory `change_reason`. Build a version graph view that reads like a Git history.

### Download and view are different actions
`/api/documents/[versionId]/content` authorises, writes an audit event, then streams from MinIO. Log `DOWNLOAD`. For in-browser viewing, render pages server-side as images with a per-user watermark (name, ID, timestamp) and log `VIEW`. If both hand over the same bytes, "count every view" is meaningless.

### Merkle audit log
Each audit event gets `leaf_hash = sha256(canonical_json(event))`. A worker job builds an incremental Merkle tree over the leaves and writes a signed `merkle_checkpoint` every N events or every 5 minutes.

Expose `getInclusionProof(eventId)` returning the O(log n) audit path, and a verification endpoint that recomputes the root. This is the difference between "trust our database" and "here is proof this event was in the log signed at 14:32 on 12 August."

Define a `LedgerAnchor` interface with a `LocalSignedAnchor` implementation for the MVP. Do not build a blockchain. Keep the seam clean so Hyperledger Fabric or MeitY NBFLite can be dropped in later.

### Integrity verification
`/api/verify/[versionId]` — re-fetch the object, recompute SHA-256, compare against the recorded hash, verify the audit chain and the enclosing Merkle checkpoint. Return a deterministic status:

```
VERIFIED  ✓ hash intact  ✓ audit chain intact  ✓ checkpoint valid  ✓ custody complete
```

or a specific failure: `HASH_MISMATCH`, `CUSTODY_GAP`, `CHECKPOINT_INVALID`, `OBJECT_MISSING`. This is a **deterministic integrity state, not a score** — no percentages, no confidence values.

### Authorisation
One function is the only path to a document:

```ts
authorize(actor, action, resource): Promise<Decision>
```

It evaluates, in order: org type → role → case membership (`case_members`, active) → `document.classification <= user.clearance_level` → jurisdiction → active break-glass grant. Every denial writes an `ACCESS_DENIED` audit event with the reason.

Write unit tests for the policy matrix before wiring it to UI. At minimum: a constable outside a case cannot read its documents; a `PROTECTED_WITNESS` statement is invisible to clearance < 3 including in search results and RAG context; break-glass grants expire and are audited.

### Search
Hybrid retrieval, permission predicate pushed into the SQL:
- Lexical: `ts_rank_cd` over `document_text.tsv`, plus `pg_trgm` similarity for fuzzy names
- Semantic: pgvector cosine over `document_chunks` with HNSW
- Merge with **Reciprocal Rank Fusion** (k=60)
- The authorised-case-and-clearance predicate is a JOIN inside both branches, not a `.filter()` afterwards

### Permission-aware RAG
Retrieval is scoped by `authorize()` before anything reaches the model. Assemble context with explicit boundaries, generate with Ollama, and require citations in the response. Reject and retry any answer that produces no citation. Render a persistent banner: *AI-generated investigative assistance — not official evidence or a legal conclusion.*

### BNSS statutory clock
On case creation, instantiate deadlines from a rules table. Encode at minimum:

| Rule | Basis | Trigger |
|---|---|---|
| Chargesheet due — 90 days (serious) / 60 days (other) | BNSS ss. 187, 193 | FIR registration; threshold on `max_punishment_years` |
| Forensic visit mandatory | BNSS s. 176 | Offence punishable by 7+ years |
| Victim progress notification due | BNSS s. 193(3)(ii) | 90 days from FIR |
| Further investigation must conclude | BNSS s. 193(9) | 90 days from court permission |
| Inquest report to DM/SDM | BNSS s. 194(1) | 24 hours |
| Audio-video record to Magistrate | BNSS s. 176 | 48 hours |

A `deadline-sweep` job runs hourly, transitions status, and surfaces a case dashboard widget. Store the section reference so the UI can cite its statutory basis.

---

## Build order

Complete each phase, verify it, commit, then stop and show me before starting the next.

**Phase 0** — Scaffold, docker-compose, Drizzle schema, migrations, health checks. All six containers up and talking.
**Phase 1** — Auth.js credentials, `authorize()` with the tuple store, policy unit tests passing, case CRUD.
**Phase 2** — Upload → hash → CAS → MinIO with object lock. Version graph. Streaming download with audit. Verify by hand that the object key equals the file's SHA-256.
**Phase 3** — Audit events + outbox + Merkle checkpoints + inclusion proofs + `/api/verify`. Evidence Passport page.
**Phase 4** — Worker process, OCR job calling the Python service, text extraction into `document_text`, embeddings into `document_chunks`.
**Phase 5** — Hybrid search with permission pre-filtering. Prove the predicate is in the SQL by reading the query plan.
**Phase 6** — RAG assistant with mandatory citations.
**Phase 7** — BNSS statutory clock, custody timeline UI, audit viewer. Swap Auth.js to Keycloak OIDC.
**Phase 8** — Demo seed and tamper demo.

## Demo scripts

`pnpm demo:seed` — one realistic case: an FIR, 3 witness statements (one Gujarati handwritten scan, one audio), 2 forensic reports, a site inspection report, a charge sheet draft, plus 4 users across 3 organisations with different clearances, and a `PROTECTED_WITNESS` statement only one of them can see.

`pnpm demo:tamper` — the money demo. Two paths:
1. Attempt to overwrite a locked object directly in MinIO, bypassing the app. **MinIO rejects it** — compliance-mode Object Lock means even an administrator cannot. Print the rejection.
2. On a deliberately unlocked demo bucket, force the overwrite, then run `/api/verify` and show `HASH_MISMATCH` with the custody event that last touched it.

Together these show *prevented* and *detected*.

## Conventions

- TypeScript strict, no `any`, no non-null assertions on database results.
- Zod-validate every Server Action input at the boundary.
- Never `console.log` document content or hashes of personal data in production paths.
- Seed data must use clearly fictional names and case numbers.
- Commit per phase with a message describing the invariant the phase upholds.
- Write the CLAUDE.md first, listing the eight invariants and the pnpm/docker commands, so future sessions inherit them.

## Explicitly out of scope for the MVP

Real blockchain network · CCA eSign integration · e-Courts e-Filing API · India Post API · Bar Council verification · entity relationship graph · AI redaction · contradiction detection · multi-tenancy · Kubernetes.

Leave a clean interface seam where each would attach. Do not stub them in the UI as if they work — a fake feature in a demo is worse than an absent one.
