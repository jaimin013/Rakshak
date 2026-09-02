import { redirect } from 'next/navigation';

export default function CaseEvidenceRedirect({ params }: { params: { caseId: string } }) {
  redirect(`/cases/${params.caseId}`);
}
