# Deployment Architecture

## 1. MVP Development Setup (Docker Compose)

```bash
docker compose up -d
npm run dev
```

## 2. Enterprise Government Production Setup (Kubernetes & NIC Cloud)

- **Container Orchestration**: Kubernetes (K8s) deployed on State Data Centre (SDC) private cloud.
- **Identity & Access**: Keycloak OIDC integrated with Digital India e-Pramaan / CCTNS IAM.
- **Object Storage**: Distributed MinIO cluster with WORM Object Locking.
- **Ledger**: Hyperledger Fabric 2.5 permissioned network across Police HQ, FSL, and High Court nodes.
