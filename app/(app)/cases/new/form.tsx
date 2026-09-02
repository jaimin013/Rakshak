'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { createCase, type ActionResult } from '@/lib/cases/actions';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Registering…' : 'Register case'}
    </Button>
  );
}

export function NewCaseForm({ jurisdiction }: { jurisdiction: string }) {
  const [state, formAction] = useActionState<ActionResult | null, FormData>(createCase, null);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="caseNumber" label="Case number" placeholder="CR/0142/2026" required />
        <Field name="firId" label="FIR ID" placeholder="FIR-2026-000142" required />
      </div>

      <Field name="title" label="Title" placeholder="Subject of the investigation" required />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="policeStation" label="Police station" required />
        <Field name="jurisdiction" label="Jurisdiction" defaultValue={jurisdiction} required />
      </div>

      <Field
        name="offenceSections"
        label="Offence sections"
        placeholder="BNS s. 303(2), BNS s. 317(2)"
        hint="Comma separated."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="maxPunishmentYears"
          label="Maximum punishment (years)"
          type="number"
          defaultValue="7"
          hint="Decides the chargesheet deadline and whether a forensic visit is mandatory."
          required
        />
        <Field name="openedAt" label="FIR registered on" type="date" defaultValue={today} required />
      </div>

      {state && !state.ok ? (
        <p role="alert" className="text-sm text-breached">
          {state.error}
        </p>
      ) : null}

      <div className="mt-2">
        <SubmitButton />
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  hint,
  ...props
}: { name: string; label: string; hint?: string } & React.ComponentProps<'input'>) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} {...props} />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
