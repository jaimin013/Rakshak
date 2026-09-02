import { redirect } from 'next/navigation';

export default function CaseDocsRedirect({ params }: { params: { caseId: string } }) {
  redirect(`/cases/${params.caseId}`);
}
