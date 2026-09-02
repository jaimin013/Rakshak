'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Quote, Send, Sparkles } from 'lucide-react';
import { api, type CaseLensAnswer } from '@/lib/client/api';

interface Turn {
  id: string;
  question: string;
  answer: CaseLensAnswer | null;
  error: string | null;
}

const SUGGESTIONS = [
  'What links the suspect to the stolen vehicle?',
  'What did the witnesses observe on the night of the theft?',
  'What was recovered during the warehouse search?',
  'What did the forensic examination of the scanner find?',
];

/**
 * CaseLens.
 *
 * Retrieval runs server-side over the documents this officer is cleared to
 * read, and every answer is assembled from passages that are shown with their
 * source. Where the corpus does not support an answer, it says so rather than
 * producing one — an investigative tool that invents detail is worse than none.
 */
export function CaseLensChat({ caseId }: { caseId: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const ask = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    const id = `turn-${Date.now()}`;
    setTurns((current) => [...current, { id, question: trimmed, answer: null, error: null }]);
    setQuestion('');
    setBusy(true);

    try {
      const answer = await api.askCaseLens(caseId, trimmed);
      setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, answer } : turn)));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Query failed.';
      setTurns((current) => current.map((turn) => (turn.id === id ? { ...turn, error: message } : turn)));
    } finally {
      setBusy(false);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
    }
  };

  return (
    <section className="panel flex h-[640px] flex-col">
      <div className="panel-header">
        <h2 className="panel-title flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-gold-400" />
          CaseLens
        </h2>
        <p className="text-[11px] text-slate-500">Grounded in documents you are cleared to read</p>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {turns.length === 0 && (
          <div className="space-y-3 py-8 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-slate-600" />
            <p className="text-sm font-semibold text-slate-300">Ask a question about this case file</p>
            <p className="mx-auto max-w-md text-[11px] leading-relaxed text-slate-500">
              Answers are drawn from the indexed text of documents in this case, and every passage is shown with the
              document it came from. Documents above your clearance are excluded from the search.
            </p>
            <div className="mx-auto flex max-w-lg flex-wrap justify-center gap-2 pt-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => ask(suggestion)}
                  className="rounded-full border border-gov-700 bg-gov-850 px-3 py-1.5 text-[11px] text-slate-300 transition-colors hover:bg-gov-800 hover:text-slate-100"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id} className="space-y-2">
            <div className="flex justify-end">
              <p className="max-w-[80%] rounded-lg rounded-br-sm bg-gov-800 px-3 py-2 text-[13px] text-slate-100">
                {turn.question}
              </p>
            </div>

            {!turn.answer && !turn.error && (
              <p className="flex items-center gap-2 text-[11px] text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Searching the case corpus…
              </p>
            )}

            {turn.error && (
              <p className="rounded border border-rose-900 bg-rose-950/50 px-3 py-2 text-xs text-rose-300">
                {turn.error}
              </p>
            )}

            {turn.answer && (
              <div className="space-y-2 rounded-lg rounded-bl-sm border border-gov-800 bg-gov-950 p-3">
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
                  <Sparkles className="h-3 w-3 text-gold-400" />
                  <span>CASELENS</span>
                  <span>·</span>
                  <span>confidence {(turn.answer.confidence * 100).toFixed(0)}%</span>
                  <span>·</span>
                  <span>{turn.answer.corpusSize} docs searched</span>
                </div>

                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-slate-200">
                  {turn.answer.answer}
                </p>

                {turn.answer.citations.length > 0 && (
                  <div className="space-y-1.5 border-t border-gov-800 pt-2">
                    <p className="font-mono text-[10px] uppercase tracking-wide text-slate-500">Sources</p>
                    {turn.answer.citations.map((citation) => (
                      <Link
                        key={`${citation.documentId}-${citation.charOffset}`}
                        href={`/documents/${citation.documentId}`}
                        className="flex gap-2 rounded border border-gov-800 bg-gov-900 p-2 transition-colors hover:border-gold-500/40"
                      >
                        <Quote className="mt-0.5 h-3 w-3 shrink-0 text-gold-500" />
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-semibold text-slate-200">
                            {citation.documentTitle}
                          </span>
                          <span className="line-clamp-2 text-[10px] leading-snug text-slate-500">
                            “{citation.passage}”
                          </span>
                          <span className="font-mono text-[9px] text-slate-600">
                            {citation.documentId} · offset {citation.charOffset}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="flex shrink-0 items-center gap-2 border-t border-gov-800 p-3"
      >
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about evidence, witnesses, timeline…"
          className="input flex-1"
          disabled={busy}
        />
        <button type="submit" disabled={busy || !question.trim()} className="btn-primary shrink-0">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </section>
  );
}
