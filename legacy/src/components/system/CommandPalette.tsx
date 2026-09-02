'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CornerDownLeft, Search } from 'lucide-react';
import { NAV_ITEMS } from '@/lib/navigation';
import { api } from '@/lib/client/api';
import type { Case, DocumentItem } from '@/types';

interface Command {
  id: string;
  label: string;
  hint: string;
  group: string;
  href: string;
}

/**
 * Ctrl+K navigation. The header has always advertised this shortcut; this makes
 * it real, and it doubles as the fastest way to reach any case or document
 * during a demo without hunting through menus.
 */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [cases, setCases] = useState<Case[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Global shortcut, plus Escape to dismiss.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(true);
      }
      if (event.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenChange]);

  // Load the searchable corpus the first time the palette is opened.
  useEffect(() => {
    if (!open || cases.length || documents.length) return;
    Promise.all([api.listCases(), api.listDocuments()])
      .then(([caseResult, documentResult]) => {
        setCases(caseResult.cases);
        setDocuments(documentResult.documents);
      })
      .catch(() => {
        /* Navigation still works without the corpus. */
      });
  }, [open, cases.length, documents.length]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      inputRef.current?.focus();
    }
  }, [open]);

  const commands = useMemo<Command[]>(
    () => [
      ...NAV_ITEMS.map((item) => ({
        id: `nav:${item.href}`,
        label: item.label,
        hint: item.title,
        group: 'Navigate',
        href: item.href,
      })),
      ...cases.map((record) => ({
        id: `case:${record.id}`,
        label: record.title,
        hint: `${record.id} · ${record.caseType}`,
        group: 'Cases',
        href: `/cases/${record.id}`,
      })),
      ...documents.map((document) => ({
        id: `doc:${document.id}`,
        label: document.title,
        hint: `${document.id} · ${document.documentType.replace(/_/g, ' ')}`,
        group: 'Evidence',
        href: `/documents/${document.id}`,
      })),
    ],
    [cases, documents],
  );

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands.slice(0, 8);
    return commands
      .filter((command) => `${command.label} ${command.hint}`.toLowerCase().includes(needle))
      .slice(0, 12);
  }, [commands, query]);

  const clampedCursor = Math.min(cursor, Math.max(results.length - 1, 0));

  if (!open) return null;

  const go = (command: Command) => {
    onOpenChange(false);
    router.push(command.href);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-gov-950/80 p-4 pt-[12vh] backdrop-blur-sm"
      onClick={() => onOpenChange(false)}
      role="presentation"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-gov-700 bg-gov-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-3 border-b border-gov-800 px-4">
          <Search className="h-4 w-4 shrink-0 text-slate-500" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setCursor((value) => Math.min(value + 1, results.length - 1));
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setCursor((value) => Math.max(value - 1, 0));
              }
              if (event.key === 'Enter' && results[clampedCursor]) {
                event.preventDefault();
                go(results[clampedCursor]);
              }
            }}
            placeholder="Search cases, evidence and screens…"
            className="w-full bg-transparent py-3.5 text-sm text-slate-100 outline-none placeholder:text-slate-500"
          />
          <kbd className="rounded border border-gov-700 bg-gov-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
            ESC
          </kbd>
        </div>

        <ul className="max-h-80 overflow-y-auto py-2">
          {results.length === 0 && (
            <li className="px-4 py-6 text-center text-xs text-slate-500">No matches for “{query}”.</li>
          )}
          {results.map((command, index) => (
            <li key={command.id}>
              <button
                type="button"
                onMouseEnter={() => setCursor(index)}
                onClick={() => go(command)}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                  index === clampedCursor ? 'bg-gov-800' : 'hover:bg-gov-850'
                }`}
              >
                <span className="w-20 shrink-0 font-mono text-[10px] uppercase tracking-wide text-slate-500">
                  {command.group}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-slate-100">{command.label}</span>
                  <span className="block truncate font-mono text-[11px] text-slate-500">{command.hint}</span>
                </span>
                {index === clampedCursor && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-gold-400" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
