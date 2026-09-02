import Link from 'next/link';
import { FileQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <FileQuestion className="h-12 w-12 text-slate-600" />
      <h1 className="font-mono text-lg font-bold text-slate-200">Page not found</h1>
      <p className="max-w-sm text-xs leading-relaxed text-slate-500">
        The screen you requested does not exist on this node.
      </p>
      <Link href="/dashboard" className="btn-primary">
        Return to dashboard
      </Link>
    </div>
  );
}
