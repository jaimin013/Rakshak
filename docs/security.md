# RAKSHAK Security & Access Control Model

## 1. Multi-Layer Access Control (RBAC + ABAC + Case Assignment)

RAKSHAK implements strict operational isolation:

1. **Investigating Officer (IO)**: Full access to assigned cases, evidence upload, annotation, redaction, and CaseLens queries.
2. **Supervising Officer (SP)**: Supervisory overview, document approvals, access request approvals, audit reviews.
3. **Forensic Officer (FO)**: Authorized evidence receipt, FSL hardware/digital report upload, custody transfer.
4. **Prosecutor (PROS)**: Authorized prosecution file access, secure disclosure package creation for High Court/Magistrate.
5. **Auditor (AUD)**: Read-only verification access to audit logs, custody histories, and integrity reports.
6. **System Administrator (ADMIN)**: System configuration, user account management, storage health. **Crucially: System Administrators do NOT possess operational clearance to view confidential case content.**

## 2. Emergency Break-Glass Workflow

For life-critical or imminent raid situations, officers can trigger an **Emergency Break-Glass** protocol requiring operational justification and duration specification. Every break-glass session generates a high-priority audit event flagged to MHA oversight.

## 3. Cryptographic Tamper Evidence

Every action creates an append-only audit event where:
`Event_N.hash = SHA256(Event_N-1.hash + Event_N.details)`
This ensures any historical audit log modification breaks the cryptographic hash chain instantly.
