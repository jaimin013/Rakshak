// SHA-256 Cryptographic Engine & Tamper Detection Simulator

export async function computeSHA256(data: string | ArrayBuffer): Promise<string> {
  const encoder = new TextEncoder();
  const buffer = typeof data === 'string' ? encoder.encode(data) : data;
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export interface VerificationResult {
  storedHash: string;
  calculatedHash: string;
  isMatch: boolean;
  status: 'VERIFIED' | 'TAMPERED';
  timestamp: string;
  signatureValid: boolean;
  ledgerAnchorValid: boolean;
  blockchainTxId?: string;
  certificateSerial?: string;
  details: string;
}

export function verifyDocumentIntegrity(
  storedHash: string,
  currentContentOrHash: string,
  isSimulatedTampered: boolean = false
): VerificationResult {
  const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
  
  if (isSimulatedTampered) {
    // Generate a deliberate mismatch for demonstration
    const tamperedHash = 'f0e9d8c7b6a594837261504938271605f0e9d8c7b6a594837261504938271605';
    return {
      storedHash,
      calculatedHash: tamperedHash,
      isMatch: false,
      status: 'TAMPERED',
      timestamp,
      signatureValid: false,
      ledgerAnchorValid: false,
      details: 'INTEGRITY FAILURE: Calculated hash does not match original stored fingerprint. Document content has been altered or corrupted post-registration.',
    };
  }

  const isMatch = storedHash.toLowerCase() === currentContentOrHash.toLowerCase();

  return {
    storedHash,
    calculatedHash: currentContentOrHash,
    isMatch,
    status: isMatch ? 'VERIFIED' : 'TAMPERED',
    timestamp,
    signatureValid: isMatch,
    ledgerAnchorValid: isMatch,
    certificateSerial: 'NIC-CERT-881920-GJ',
    details: isMatch 
      ? 'VERIFICATION SUCCESS: Document hash matches original immutable ledger record with 100% cryptographic precision.'
      : 'INTEGRITY MISMATCH: Calculated document fingerprint differs from registered ledger anchor.',
  };
}
