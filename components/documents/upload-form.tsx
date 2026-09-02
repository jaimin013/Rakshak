'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { Upload } from 'lucide-react';
import { uploadDocument, type UploadResult } from '@/lib/documents/actions';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { CLASSIFICATIONS, type Classification } from '@/lib/authz/classification';

const DOC_TYPES = [
  'FIR',
  'INVESTIGATION_RECORD',
  'WITNESS_STATEMENT',
  'CHARGE_SHEET',
  'FORENSIC_REPORT',
  'COURT_FILING',
  'EVIDENCE_RECORD',
  'LEGAL_NOTICE',
  'JUDGMENT',
] as const;

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      <Upload className="h-4 w-4" aria-hidden />
      {pending ? 'Hashing and storing…' : 'Register document'}
    </Button>
  );
}

export function UploadForm({
  caseId,
  maxClassification,
}: {
  caseId: string;
  maxClassification: number;
}) {
  const [state, formAction] = useActionState<UploadResult | null, FormData>(uploadDocument, null);
  const [fileName, setFileName] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const allowed = CLASSIFICATIONS.filter(
    (_, index) => index <= maxClassification,
  ) as Classification[];

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="caseId" value={caseId} />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required placeholder="Statement of the site supervisor" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="docType">Type</Label>
          <select
            id="docType"
            name="docType"
            required
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm"
          >
            {DOC_TYPES.map((type) => (
              <option key={type} value={type}>
                {type.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="classification">Classification</Label>
          <select
            id="classification"
            name="classification"
            required
            defaultValue="INTERNAL"
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm"
          >
            {allowed.map((value) => (
              <option key={value} value={value}>
                {value.replace(/_/g, ' ').toLowerCase()}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            You cannot classify a document above your own clearance.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="occurredAt">Document dated</Label>
        <Input id="occurredAt" name="occurredAt" type="date" defaultValue={today} required />
        <p className="text-xs text-muted-foreground">
          When the document came into existence — not today. A statement taken on 17 August and
          uploaded in September carries both dates, and a court cares about each.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="file">File</Label>
        <Input
          id="file"
          name="file"
          type="file"
          required
          accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.gif,.mp3,.wav,.m4a,.ogg,.mp4,.mov,.webm,.txt"
          onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
          className="file:mr-3 file:rounded file:border-0 file:bg-muted file:px-3 file:py-1 file:text-xs"
        />
        {fileName ? (
          <p className="text-xs text-muted-foreground">
            {fileName} — stored under its own SHA-256, write-once, with a 7-year retention lock.
          </p>
        ) : null}
      </div>

      {state && !state.ok ? (
        <p role="alert" className="text-sm text-breached">
          {state.error}
        </p>
      ) : null}

      {state?.ok ? (
        <div className="rounded border border-verified/30 bg-verified/5 p-3 text-sm">
          <p className="font-medium text-verified">
            {state.deduplicated
              ? 'Stored — these exact bytes were already in the vault'
              : 'Stored and locked'}
          </p>
          <p className="hash mt-1 text-xs text-muted-foreground">{state.sha256}</p>
          {state.deduplicated ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Identical content produces an identical key, so it was not written twice. The custody
              record for this filing is still its own.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-1">
        <SubmitButton />
      </div>
    </form>
  );
}
