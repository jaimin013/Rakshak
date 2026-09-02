import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

// Self-hosted at build time by next/font — no external request at runtime, which
// matters because the presentation network cannot be relied on.
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'RAKSHAK — Secure Digital Evidence Platform',
    template: '%s · RAKSHAK',
  },
  description:
    'Secure digital evidence and legal document management for law enforcement, forensic laboratories, prosecution and the courts. Smart India Hackathon problem statement 26190.',
};

export const viewport: Viewport = {
  themeColor: '#070B19',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-gov-950 text-slate-100 antialiased selection:bg-gold-500/30 selection:text-gold-200">
        {children}
      </body>
    </html>
  );
}
