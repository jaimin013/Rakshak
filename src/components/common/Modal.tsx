'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Shared dialog shell: backdrop dismiss, Escape to close, focus moved into the
 * dialog on open and background scroll locked while it is up.
 */
export function Modal({
  title,
  icon,
  onClose,
  children,
  footer,
  width = 'max-w-2xl',
}: {
  title: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-gov-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={`flex max-h-[90vh] w-full ${width} flex-col overflow-hidden rounded-lg border border-gov-700 bg-gov-900 shadow-2xl outline-none`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gov-800 bg-gov-950 px-4 py-3">
          <h3 className="flex min-w-0 items-center gap-2 font-mono text-[13px] font-bold uppercase tracking-wide text-slate-100">
            {icon}
            <span className="truncate">{title}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded p-1 text-slate-400 transition-colors hover:bg-gov-800 hover:text-slate-100"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>

        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-gov-800 bg-gov-950 px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
