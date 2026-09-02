import { redirect } from 'next/navigation';
import { requireActor } from '@/lib/auth/session';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NewCaseForm } from './form';

export const dynamic = 'force-dynamic';

export default async function NewCasePage() {
  const actor = await requireActor();
  if (actor.orgType !== 'POLICE') redirect('/cases');

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>Register a case</CardTitle>
          <CardDescription>
            The FIR registration date starts every statutory clock under the BNSS, so it is recorded
            as the date the FIR was registered — not the date this record was created.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewCaseForm jurisdiction={actor.jurisdiction} />
        </CardContent>
      </Card>
    </div>
  );
}
