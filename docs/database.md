# Database Schema & Relational Structure

## Relational Entity Schema

RAKSHAK utilizes PostgreSQL + pgvector:

- `users` (id, name, role, department, security_clearance, badge_number)
- `cases` (id, title, status, priority, classification, lead_officer_id, supervising_officer_id)
- `documents` (id, case_id, title, file_name, document_type, classification, current_version, sha256_hash, minio_path)
- `document_versions` (version_id, document_id, version_number, sha256_hash, created_by, digital_signature)
- `custody_events` (id, document_id, timestamp, actor_id, action, from_location, to_location, reference_hash)
- `audit_events` (id, timestamp, user_id, action, target_id, result, hash, previous_hash)
- `access_requests` (id, requester_id, document_id, case_id, urgency, status, reviewed_by)
- `secure_packages` (id, package_id, recipient_org, watermark_text, expires_at, status)
