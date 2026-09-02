'use client';

import { useEffect } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * Route-level error boundary. Keeps a fault contained to the page body rather
 * than blanking the whole application mid-demonstration.
 */
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error('Route error:', error);
  }, [error]);

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-lg border border-rose-900 bg-rose-950/30 p-8 text-center">
      <AlertTriangle className="mx-auto h-10 w-10 text-rose-400" />
      <h2 className="font-mono text-sm font-bold text-rose-300">This screen could not be loaded</h2>
      <p className="text-xs leading-relaxed text-slate-300">{error.message}</p>
      <button type="button" onClick={reset} className="btn-secondary mx-auto">
        <RotateCcw className="h-3.5 w-3.5" />
        Try again
      </button>
    </div>
  );
}
