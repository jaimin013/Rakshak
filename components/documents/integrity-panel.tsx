import { CheckCircle2, ShieldAlert, ShieldCheck, Clock } from 'lucide-react';
import type { VerificationResult } from '@/lib/verify';

const STATUS_COPY: Record<
  VerificationResult['status'],
  { label: string; tone: 'verified' | 'breached'; explanation: string }
> = {
  VERIFIED: {
    label: 'VERIFIED',
    tone: 'verified',
    explanation:
      'The stored bytes hash to the recorded value, the audit log recomputes to its signed root, and custody is unbroken.',
  },
  HASH_MISMATCH: {
    label: 'HASH MISMATCH',
    tone: 'breached',
    explanation:
      'The stored bytes no longer hash to the value recorded when this version was filed. The content has been altered since.',
  },
  OBJECT_MISSING: {
    label: 'OBJECT MISSING',
    tone: 'breached',
    explanation:
      'The record exists but the stored object cannot be read. The document cannot be produced.',
  },
  CHECKPOINT_INVALID: {
    label: 'CHECKPOINT INVALID',
    tone: 'breached',
    explanation:
      'The audit log does not recompute to the root its checkpoint signed. Events have been altered, removed or reordered.',
  },
  CUSTODY_GAP: {
    label: 'CUSTODY GAP',
    tone: 'breached',
    explanation:
      'No custody event records this version entering the system, so its provenance cannot be traced end to end.',
  },
};

/**
 * Integrity is shown as one of five states and never as a score.
 *
 * There is deliberately no percentage and no progress bar. "94% verified" is
 * not a fact about a document — either the bytes hash to the recorded value or
 * they do not — and a number invites a judgement call where arithmetic has
 * already produced an answer.
 */
export function IntegrityPanel({ result }: { result: VerificationResult }) {
  const copy = STATUS_COPY[result.status];
  const verified = copy.tone === 'verified';

  return (
    <div
      className={`rounded-lg border p-4 ${
        verified ? 'border-verified/30 bg-verified/5' : 'border-breached/30 bg-breached/5'
      }`}
    >
      <div className="flex items-center gap-2">
        {verified ? (
          <ShieldCheck className="h-5 w-5 text-verified" aria-hidden />
        ) : (
          <ShieldAlert className="h-5 w-5 text-breached" aria-hidden />
        )}
        <span
          className={`text-sm font-semibold tracking-wide ${
            verified ? 'text-verified' : 'text-breached'
          }`}
        >
          {copy.label}
        </span>
      </div>

      <p className="mt-2 text-sm text-muted-foreground">{copy.explanation}</p>

      <ul className="mt-3 flex flex-col gap-1.5">
        {result.checks.map((check) => (
          <li key={check.name} className="flex items-start gap-2 text-xs">
            {check.passed ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" aria-hidden />
            ) : (
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-breached" aria-hidden />
            )}
            <span>
              <span className="font-medium">{check.name.replace('_', ' ')}</span>{' '}
              <span className="text-muted-foreground">{check.detail}</span>
            </span>
          </li>
        ))}
      </ul>

      {result.status === 'HASH_MISMATCH' ? (
        <div className="mt-3 rounded border border-breached/30 bg-surface p-3">
          <p className="text-xs font-medium">Recorded when filed</p>
          <code className="hash mt-0.5 block text-[11px]">{result.recordedSha256}</code>
          <p className="mt-2 text-xs font-medium">Stored bytes hash to</p>
          <code className="hash mt-0.5 block text-[11px] text-breached">
            {result.actualSha256}
          </code>
          {result.lastCustodyEvent ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Last custody event: {result.lastCustodyEvent.eventType.replace(/_/g, ' ').toLowerCase()} on{' '}
              {new Date(result.lastCustodyEvent.occurredAt).toLocaleString('en-IN')}
              {result.lastCustodyEvent.reason ? ` — ${result.lastCustodyEvent.reason}` : ''}
            </p>
          ) : null}
        </div>
      ) : null}

      {result.checkpoint ? (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-xs font-medium">Attested by a signed checkpoint</p>
          <dl className="mt-1.5 flex flex-col gap-1 text-[11px] text-muted-foreground">
            <div>
              <dt className="inline">Root </dt>
              <dd className="hash inline">{result.checkpoint.rootHash}</dd>
            </div>
            <div>
              <dt className="inline">Signed </dt>
              <dd className="inline">
                {new Date(result.checkpoint.signedAt).toLocaleString('en-IN')} by{' '}
                {result.checkpoint.keyId}, {result.checkpoint.algorithm}
              </dd>
            </div>
            {result.inclusionProof ? (
              <div>
                <dt className="inline">Proof </dt>
                <dd className="inline">
                  leaf {result.inclusionProof.leafIndex} of {result.inclusionProof.treeSize},{' '}
                  {result.inclusionProof.path.length} sibling hash
                  {result.inclusionProof.path.length === 1 ? '' : 'es'}
                </dd>
              </div>
            ) : null}
          </dl>

          {!result.checkpoint.externallyAnchored ? (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <Clock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              <span>
                Signed and stored by this system. The signature proves the log has not been
                altered without the key, but the root is not published outside this operator&rsquo;s
                control.
              </span>
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 border-t border-border pt-3 text-[11px] text-muted-foreground">
          No signed checkpoint covers this event yet. Checkpoints are signed every five minutes,
          or sooner once enough events accumulate.
        </p>
      )}

      <p className="mt-3 text-[11px] text-muted-foreground">
        Anyone can re-run this check without an account, at{' '}
        <code className="hash">/api/verify/{result.versionId}</code>. The response carries the
        public key and the exact signed statement, so it can be verified with{' '}
        <code>openssl</code> alone.
      </p>
    </div>
  );
}
