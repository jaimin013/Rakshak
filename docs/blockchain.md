# Hyperledger Fabric Integration Architecture

## 1. Permissioned Government Ledger Network

RAKSHAK anchors document SHA-256 fingerprints on a permissioned Hyperledger Fabric network shared across state criminal justice stakeholders:

- `peer0.crimebranch.rakshak.gov.in` (Law Enforcement Peer)
- `peer0.fsl.rakshak.gov.in` (Forensic Science Lab Peer)
- `peer0.highcourt.rakshak.gov.in` (Judiciary Peer)

## 2. Local Ledger Adapter (MVP Development Mode)

For local development and hackathon evaluation, RAKSHAK provides a clean `LocalLedgerAdapter` implementing the production `BlockchainService` interface. This generates valid transaction IDs (`TX-8A92F401B9...`), block numbers, and endorsement signatures without requiring a 20GB local Fabric cluster setup.
