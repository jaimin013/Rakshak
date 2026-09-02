# RAKSHAK System Architecture Overview

RAKSHAK is an Evidence-Centric Digital Evidence & Legal Intelligence Platform built for Indian criminal justice interoperability.

## 1. Core Architecture Paradigm: Evidence Objects vs Simple Files

Unlike traditional Document Management Systems that treat files as simple binary blobs in folders (`Folder → File`), RAKSHAK wraps every legal document inside a cryptographic **Evidence Object**:

```text
Evidence Object Container
 ├── Original Immutable File (Object-Lock WORM in MinIO)
 ├── SHA-256 Cryptographic Fingerprint
 ├── Digital Signature (RSA-256 / Government PKI)
 ├── Timestamp & Hyperledger Fabric Blockchain Anchor
 ├── Version History (Append-only)
 ├── Chain of Custody (Immutable timeline)
 ├── Cryptographic Audit Trail (Hash-chained log)
 ├── Dynamic Access Policy (RBAC + Case Assignment)
 ├── CaseLens AI Intelligence (Vector embeddings, citations)
 └── Verification Engine (Public & internal proof certificate)
```

## 2. Platform Component Topology

- **Frontend**: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui components.
- **Backend Services**: Next.js API Routes / NestJS REST controllers with DTO validation.
- **Storage Layer**: MinIO Object Storage (S3-compliant, object locking enabled).
- **Database Layer**: PostgreSQL + pgvector for document metadata and vector similarity embeddings.
- **Ledger Engine**: Hyperledger Fabric integration abstraction with local permissioned ledger adapter.
- **AI Intelligence**: CaseLens RAG engine with zero-uncited hallucination guarantee, PaddleOCR text extraction, entity topology extraction.
