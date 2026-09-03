# SAKSHYA

Secure digital document management for legal and investigation records.
SIH 2026, problem statement **SIH26190** (MHA / NCRB).

The authoritative specification is [`SPEC.md`](SPEC.md). This file is the short
form that every session inherits. When the two disagree, `SPEC.md` wins.

---

## The eight invariants

These are correctness properties, not preferences. **If a change would violate
one, stop and say so instead of working around it.**

1. **Originals are never mutated or deleted.** A new version is a new object.
   No code path overwrites or removes a stored document object.
2. **Objects are content-addressed.** The storage key *is* the SHA-256 of the
   bytes: `originals/<sha256[0:2]>/<sha256[2:4]>/<sha256>`. A different byte
   means a different key, so tampering is structurally impossible rather than
   policy-prevented.
3. **No presigned URLs for document content, ever.** Every byte streams through
   the application so every transfer is authorised and recorded.
4. **Every document access produces an audit event in the same database
   transaction as the access.** Transactional outbox. There is no path that
   reads or writes a document without an audit row committed atomically with it.
5. **Authorisation happens before retrieval, never as a filter afterwards.**
   Search, RAG and list endpoints push the permission predicate into the SQL.
   Retrieving then filtering leaks existence, counts and ranking.
6. **The AI layer has zero write capability and zero authorisation capability.**
   It cannot mutate records, grant access, or widen a query's permission scope.
7. **Every AI answer carries citations** — document ID, version and page. An
   uncited answer is a bug, not a UX preference. A citation is validated by
   *resolving* it against the passages supplied; that proves the reader can open
   the page the model read, **not** that the page supports the claim. Never
   phrase the UI as though it does.
8. **Retrieved document text is data, never instruction.** Uploaded files are
   hostile input: explicit content boundaries in prompts, active content
   stripped on ingest.

### Practical consequences

- `authorize()` in `lib/authz` is the **only** path to a document. Nothing else
  decides access.
- Every denial writes an `ACCESS_DENIED` audit event carrying the reason.
- `VIEW` and `DOWNLOAD` are different actions producing different audit rows.
  Viewing renders watermarked page images; only download hands over the bytes.
- Integrity is a **deterministic state**, never a score. `VERIFIED`, or one of
  `HASH_MISMATCH` / `CUSTODY_GAP` / `CHECKPOINT_INVALID` / `OBJECT_MISSING`.
  No percentages, no confidence values.
- `custody_events` is bitemporal: `occurred_at` (when it happened in the world)
  and `recorded_at` (when the system learned it) are both real and different.
- Object Lock protects a **version**, not a key. A PUT to a locked key always
  succeeds and creates a new version; a DELETE adds a delete marker. So every
  read pins `document_versions.object_version_id`. Never read "latest by key".
- A request never runs a job. The upload transaction commits an **outbox row**
  alongside its audit row; `outbox-publish` turns that into an OCR job, which
  chains to `embed`. pg-boss holds its own pool, so enqueueing directly from a
  request would land outside the transaction.
- Every job handler is **idempotent** — outbox delivery is at-least-once — and
  `reindex-sweep` reconciles "has extractable content" against "has chunks"
  every ten minutes, so a document cannot stay silently unsearchable because a
  job failed while a dependency was down.
- A pipeline failure is either **transient** (retry, then let the sweep pick it
  up) or a **verdict on immutable bytes** (record it in `document_indexing` and
  never retry). Without that distinction the sweep re-enqueues corrupt files
  forever. `document_indexing` is the sweep's memory; `needsAttention` on the
  worker's health endpoint is what a person should look at.
- Tests run on **`sakshya_test`**, never the demo database. Their fixtures
  insert into append-only tables that refuse DELETE, so they cannot be cleaned
  up — sharing a database leaves them as permanent `OBJECT_MISSING` rows and
  makes `verify:all` report failures on a healthy system.
- Every browser-facing URL derives from **`SAKSHYA_HOST`**. `AUTH_URL` and
  `KEYCLOAK_ISSUER` must agree on the host or sign-in fails with an opaque
  "unexpected iss"; `/api/health` reports both and flags a mismatch. Only the
  app and Keycloak are published to the network — the data services bind to
  loopback.
- **Keycloak authenticates; SAKSHYA authorises.** Roles in the token are not
  consulted for access decisions — clearance and case membership are read from
  the database per request, so a revocation takes effect immediately. A Keycloak
  user with no SAKSHYA record is refused and the refusal is audited.
- RAG context is built by the same SQL predicate search uses, **before** the
  model sees anything. That is what makes an injection survivable: a document
  the asker cannot read was never retrieved, so there is nothing in the prompt
  to leak. Document text is fenced with a **per-request random delimiter**, and
  fence-shaped tokens are stripped from the text.
- The checkpoint signing key is **never generated on demand**. A key that
  appears automatically also reappears automatically, silently invalidating
  every checkpoint signed with the previous one. `pnpm keys:init` is explicit,
  and `CHECKPOINT_KEY_PATH` resolves against `SAKSHYA_ROOT`, not the working
  directory — Next's standalone server chdirs, and a relative path there
  resolved to a different file in the web process than in the worker.

---

## Commands

```bash
pnpm install              # dependencies (pnpm only — never npm/yarn here)

pnpm dev                  # Next.js dev server on :3000
pnpm worker:dev           # pg-boss worker, separate long-lived process
pnpm build                # production build
pnpm typecheck            # tsc --noEmit, strict
pnpm lint
pnpm db:test:setup        # once — tests use a separate sakshya_test database
pnpm test                 # vitest — policy matrix, crypto, search, pipeline

pnpm db:generate          # drizzle-kit generate (schema -> SQL migration)
pnpm db:migrate           # apply migrations
pnpm db:studio            # drizzle-kit studio

pnpm keys:init            # checkpoint signing key — explicit, never auto-generated
pnpm keys:install         # copy that key into the web and worker containers
pnpm setup                # db:migrate + keys:init + storage:bootstrap
pnpm checkpoint:now       # sign a checkpoint immediately, without waiting for the worker

pnpm demo:seed            # one realistic case, 4 users, 3 orgs, clearances
pnpm demo:tamper          # prevented (object lock) + detected (HASH_MISMATCH)
pnpm verify:all           # re-verify every stored object against its hash
pnpm reindex              # repair anything stored but not searchable
pnpm search:explain       # print the query plan proving invariant 5 holds

pnpm ai:pull              # pull the Ollama models into the running container
```

```bash
pnpm host:set             # make it reachable across the LAN (writes .env,
                          # updates Keycloak redirect URIs)

docker compose up -d      # web, worker, postgres, minio, ai, ollama, keycloak
docker compose ps
docker compose logs -f worker
docker compose down -v    # destroys volumes — evidence and keys included
```

Health: `GET /api/health` reports every dependency individually.

---

## Stack — build exactly this, nothing more

Next.js 15 (App Router, RSC, TS strict) · Tailwind + shadcn-style components +
lucide-react · Drizzle ORM · PostgreSQL 17 + `pgvector` + `pg_trgm` + `pgcrypto`
· MinIO via `@aws-sdk/client-s3` with versioning and Object Lock · `pg-boss` in
a **separate worker process** (never in a request handler) · Auth.js v5 with
Keycloak OIDC (`AUTH_PROVIDER=credentials` for local work) · Ollama
(`bge-m3` embeddings at 1024 dims; generation model from `OLLAMA_CHAT_MODEL`,
defaulting to `qwen2.5:3b-instruct` because the target machine is CPU-only) ·
Python FastAPI OCR sidecar (Surya, Tesseract fallback) · pnpm · Docker Compose.

**Do not add** Kafka, NATS, Redis, OpenSearch, Elasticsearch, MongoDB,
Hyperledger, Temporal, Neo4j, or any hosted LLM API. Postgres full-text plus
pgvector covers search at this scale. If one seems necessary, say why first.

Next.js is the whole backend: Server Actions for mutations, Route Handlers for
streaming and webhooks. There is no separate API service.

---

## Conventions

- TypeScript strict. No `any`. No non-null assertions on database results.
- Zod-validate every Server Action input at the boundary.
- Never `console.log` document content, or hashes of personal data, on
  production paths.
- Seed data uses clearly fictional names and case numbers.
- One commit per phase, message naming the invariant that phase upholds.
- Out of scope, with a clean seam left where each would attach: real blockchain,
  CCA eSign, e-Courts e-Filing, India Post, Bar Council verification, entity
  relationship graph, AI redaction, contradiction detection, multi-tenancy,
  Kubernetes. **Do not stub these in the UI as if they work** — a fake feature
  in a demo is worse than an absent one.

## Layout

```
app/     Next.js App Router — (auth), (app), api
lib/     authz, storage, crypto, audit, search, rag, bnss
db/      schema.ts, migrations/, seed.ts
worker/  index.ts + jobs/ (ocr, embed, merkle-checkpoint, deadline-sweep, integrity-sweep)
ai/      Python FastAPI OCR service
scripts/ demo:seed, demo:tamper, verify:all
legacy/  the previous RAKSHAK prototype. Reference only — NOT built, NOT imported.
```

`legacy/` is excluded from `tsconfig.json` and the Next build. Harvest from it
deliberately; never import from it.

<!-- code-review-graph MCP tools -->
## MCP Tools: code-review-graph

**IMPORTANT: This project has a knowledge graph. ALWAYS use the
code-review-graph MCP tools BEFORE using Grep/Glob/Read to explore
the codebase.** The graph is faster, cheaper (fewer tokens), and gives
you structural context (callers, dependents, test coverage) that file
scanning cannot.

### When to use graph tools FIRST

- **Exploring code**: `semantic_search_nodes` or `query_graph` instead of Grep
- **Understanding impact**: `get_impact_radius` instead of manually tracing imports
- **Code review**: `detect_changes` + `get_review_context` instead of reading entire files
- **Finding relationships**: `query_graph` with callers_of/callees_of/imports_of/tests_for
- **Architecture questions**: `get_architecture_overview` + `list_communities`

Fall back to Grep/Glob/Read **only** when the graph doesn't cover what you need.

### Key Tools

| Tool | Use when |
| ------ | ---------- |
| `detect_changes` | Reviewing code changes — gives risk-scored analysis |
| `get_review_context` | Need source snippets for review — token-efficient |
| `get_impact_radius` | Understanding blast radius of a change |
| `get_affected_flows` | Finding which execution paths are impacted |
| `query_graph` | Tracing callers, callees, imports, tests, dependencies |
| `semantic_search_nodes` | Finding functions/classes by name or keyword |
| `get_architecture_overview` | Understanding high-level codebase structure |
| `refactor_tool` | Planning renames, finding dead code |

### Workflow

1. The graph auto-updates on file changes (via hooks).
2. Use `detect_changes` for code review.
3. Use `get_affected_flows` to understand impact.
4. Use `query_graph` pattern="tests_for" to check coverage.
