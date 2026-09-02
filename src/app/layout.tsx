import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RAKSHAK — Secure Digital Evidence & Legal Intelligence Platform',
  description: 'Smart India Hackathon Problem Statement 26190 — Secure Digital Evidence & Legal Document Management System',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-gov-950 text-slate-100 antialiased selection:bg-gold-500/30 selection:text-gold-300">
        {children}
      </body>
    </html>
  );
}
