import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SAKSHYA — Evidence Custody',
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
