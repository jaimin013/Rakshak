import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { PRODUCT_NAME } from '@/lib/brand';

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6">
      <div className="flex items-center gap-3">
        <ShieldCheck className="h-7 w-7 text-primary" aria-hidden />
        <h1 className="text-2xl font-semibold tracking-tight">{PRODUCT_NAME}</h1>
      </div>
      <p className="text-muted-foreground">
        Secure digital document management for legal and investigation records. Every document is an
        immutable, content-addressed evidence object with a complete custody chain.
      </p>
      <Link href="/api/health" className="text-sm text-primary underline underline-offset-4">
        System health
      </Link>
    </main>
  );
}
