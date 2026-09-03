import type { Metadata } from 'next';
import './globals.css';
import { PRODUCT_TITLE } from '@/lib/brand';

export const metadata: Metadata = {
  title: PRODUCT_TITLE,
  description:
    'Secure digital document management for legal and investigation records. Every document is a verifiable evidence object.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
