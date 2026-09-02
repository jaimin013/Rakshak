# RAKSHAK — Secure Digital Evidence & Legal Intelligence Platform

> **Protecting Evidence. Connecting Justice.**

**Smart India Hackathon — Problem Statement 26190**  
*Secure Digital Document Management System for Legal and Investigation Documents*

---

## 🛡️ Overview

RAKSHAK is a production-grade government enterprise platform designed for law enforcement agencies, forensic laboratories, prosecution units, and magistrate courts. 

Unlike traditional file storage systems (`Folder → File`), RAKSHAK turns every document into an immutable **Digital Evidence Object** secured by SHA-256 cryptographic fingerprints, Hyperledger Fabric ledger anchors, digital signatures, append-only custody logs, and CaseLens AI intelligence.

---

## 👥 Demo Authentication Credentials

For evaluator testing, use the 1-click **Role Permission Simulator** switcher in the top navigation bar or log in using these pre-configured personas:

| Role Persona | User / Badge ID | Name & Title | Security Clearance | Demo Password |
| :--- | :--- | :--- | :--- | :--- |
| **Investigating Officer** | `IO-204` | Insp. Rajesh Sharma (Lead Investigator) | CONFIDENTIAL | `Demo@123` |
| **Supervising Officer** | `SUP-101` | SP Vikramaditya Varma (Superintendent) | TOP_SECRET | `Demo@123` |
| **Forensic Officer** | `FO-118` | Dr. Ananya Swaminathan (FSL Principal Officer) | SECRET | `Demo@123` |
| **Prosecutor** | `PROS-402` | Adv. Kaviraj Roy (Special Public Prosecutor) | CONFIDENTIAL | `Demo@123` |
| **Cyber Auditor** | `AUD-001` | Col. S. K. Nair (Retd.) (MHA Oversight) | TOP_SECRET | `Demo@123` |
| **System Administrator** | `ADMIN-001` | Devendra Patel (NIC Infrastructure) | TOP_SECRET (No Content Access) | `Demo@123` |

---

## 🚀 Recommended Hackathon Presentation Demo Flow

1. **Login & Persona Switcher**: Login as `IO-204` (Insp. Rajesh Sharma). Notice the crisp Indian government cybersecurity command aesthetic.
2. **Open Primary Demo Case**: Navigate to `/cases/CR-2026-005821` (**Operation Safeguard** — Vehicle Theft Network).
3. **Digital Evidence Passport**: Inspect the Digital Evidence Passport for FIR 0582/2026 showing the SHA-256 fingerprint, RSA-256 digital signature status, and Hyperledger Fabric ledger anchor `TX-8A92F401B9...`.
4. **Upload Evidence File & Pipeline**: Click **Upload Evidence File**. Watch the live security pipeline (ClamAV malware scan -> validation -> SHA-256 -> Ledger Anchor -> PaddleOCR -> AI classification -> search indexing).
5. **Interactive Tamper Verification Demo**: Click **Verify Cryptographic Hash**. Click **Simulate Tamper** to demonstrate real-time `INTEGRITY VERIFICATION FAILED` alert.
6. **CaseLens AI Query**: Click the **CaseLens AI Assistant** tab. Ask *"What evidence links the suspect to the vehicle?"* or *"What contradictions exist between witness statements?"*. Observe verified page-level source citations.
7. **Entity Topology Graph**: Click **Entity Topology Graph** to inspect interactive node connections between suspects, vehicles, key cloning tools, and seizure locations.
8. **Court-Ordered Redaction**: Open a witness statement and click **Redact Derivative**. Select sensitive fields to generate a cryptographically linked redacted copy without altering original evidence.
9. **Access Control & Emergency Break-Glass**: Switch identity to `ADMIN-001` or unauthorized officer to demonstrate strict `ACCESS DENIED` enforcement. Click **Emergency Break-Glass** to test tactical emergency clearance.
10. **Public Verification Portal**: Open `/verify` to test external court document verification.
11. **Cryptographic Audit Trail**: Open `/audit` and click **Verify Audit Chain Integrity** to test append-only hash chaining (`Event_N.hash = SHA256(Event_N-1.hash + details)`).

---

## 🛠️ Technology Stack

- **Frontend**: Next.js 14 (App Router), TypeScript, Tailwind CSS, Lucide Icons.
- **Backend & APIs**: Next.js Server Components & REST API routes.
- **Cryptography & Security**: Web Crypto SHA-256, RSA-256 Digital Signatures, Append-only Audit Chaining.
- **Ledger Engine**: Hyperledger Fabric integration schema + LocalLedgerAdapter.
- **AI Intelligence**: CaseLens RAG Engine, Citation Mapper, Discrepancy Detector, Entity Topology Engine.
- **Storage**: MinIO S3 Object Lock WORM architecture.

---

## 💻 Running the Application Locally

```bash
# 1. Install dependencies
npm install

# 2. Start local development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
