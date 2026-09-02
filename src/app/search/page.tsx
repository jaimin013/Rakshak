'use client';

import React, { useState } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { documentStore } from '@/lib/services/documentStore';
import { authStore } from '@/lib/services/authStore';
import { DocumentItem } from '@/types';
import Link from 'next/link';
import { Search, Filter, Sparkles, FileText, Lock, ChevronRight } from 'lucide-react';
import { ClassificationBadge, IntegrityBadge } from '@/components/common/SecurityBadge';

export default function GlobalSearchPage() {
  const [query, setQuery] = useState('white vehicle');
  const [searchMode, setSearchMode] = useState<'KEYWORD' | 'SEMANTIC'>('SEMANTIC');
  const [docTypeFilter, setDocTypeFilter] = useState('ALL');
  const [classificationFilter, setClassificationFilter] = useState('ALL');

  const allDocs = documentStore.getDocuments();

  const filteredDocs = allDocs.filter(doc => {
    const perm = authStore.canViewDocument(doc);
    if (!perm.allowed) return false;

    const textToMatch = `${doc.title} ${doc.ocrText || ''} ${doc.aiSummary || ''}`.toLowerCase();
    const matchesQuery = query.trim() === '' || textToMatch.includes(query.toLowerCase()) || doc.extractedEntities?.some(e => e.toLowerCase().includes(query.toLowerCase()));
    const matchesType = docTypeFilter === 'ALL' || doc.documentType === docTypeFilter;
    const matchesClass = classificationFilter === 'ALL' || doc.classification === classificationFilter;

    return matchesQuery && matchesType && matchesClass;
  });

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Global Intelligence Search" />

        <main className="p-6 space-y-6">
          {/* Search Header Container */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-6 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gov-800 pb-4">
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Authorized Evidence Search Engine
                </h1>
                <p className="text-xs text-slate-400">
                  Cross-case keyword & semantic vector search across all authorized case documents
                </p>
              </div>

              {/* Search Mode Toggle */}
              <div className="flex items-center gap-1 bg-gov-950 p-1 rounded border border-gov-800 text-xs font-mono">
                <button
                  onClick={() => setSearchMode('KEYWORD')}
                  className={`px-3 py-1 rounded font-bold transition-colors ${
                    searchMode === 'KEYWORD' ? 'bg-gov-800 text-gold-400 border border-gold-500/40' : 'text-slate-400'
                  }`}
                >
                  Keyword Search
                </button>
                <button
                  onClick={() => setSearchMode('SEMANTIC')}
                  className={`px-3 py-1 rounded font-bold flex items-center gap-1.5 transition-colors ${
                    searchMode === 'SEMANTIC' ? 'bg-blue-950 text-blue-400 border border-blue-800' : 'text-slate-400'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Semantic Search
                </button>
              </div>
            </div>

            {/* Input Bar */}
            <div className="flex gap-2 font-mono">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    searchMode === 'SEMANTIC'
                      ? "e.g. 'vehicle seen near the scene at night' or 'key cloning device'"
                      : "Search keywords, suspect names, plate numbers..."
                  }
                  className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-4 py-2.5 pl-10 text-xs focus:border-gold-500 outline-none"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              </div>
            </div>

            {/* Filters Row */}
            <div className="flex flex-wrap items-center gap-4 text-xs font-mono pt-1">
              <div className="flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-gold-400" />
                <span className="text-slate-400">Filters:</span>
              </div>

              <div>
                <select
                  value={docTypeFilter}
                  onChange={(e) => setDocTypeFilter(e.target.value)}
                  className="bg-gov-950 border border-gov-750 text-slate-200 rounded px-2.5 py-1 text-xs focus:border-gold-500 outline-none"
                >
                  <option value="ALL">All Document Types</option>
                  <option value="FIR">FIR</option>
                  <option value="WITNESS_STATEMENT">Witness Statement</option>
                  <option value="CCTV_EVIDENCE">CCTV Evidence</option>
                  <option value="SEIZURE_MEMO">Seizure Memo</option>
                  <option value="FORENSIC_REPORT">Forensic Report</option>
                </select>
              </div>

              <div>
                <select
                  value={classificationFilter}
                  onChange={(e) => setClassificationFilter(e.target.value)}
                  className="bg-gov-950 border border-gov-750 text-slate-200 rounded px-2.5 py-1 text-xs focus:border-gold-500 outline-none"
                >
                  <option value="ALL">All Classifications</option>
                  <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                  <option value="SECRET">SECRET</option>
                  <option value="TOP_SECRET">TOP SECRET</option>
                </select>
              </div>
            </div>
          </div>

          {/* Search Results Display */}
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Showing {filteredDocs.length} matching authorized evidence records</span>
              <span>Search Mode: {searchMode}</span>
            </div>

            <div className="space-y-3">
              {filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-gov-900 border border-gov-800 hover:border-gold-500/50 rounded-lg p-5 space-y-3 shadow-xl transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="font-bold text-gold-400">{doc.id}</span>
                      <span className="text-slate-400">• Case: {doc.caseId}</span>
                      <ClassificationBadge classification={doc.classification} />
                    </div>
                    <IntegrityBadge status={doc.integrityStatus} />
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{doc.title}</h3>
                    <p className="text-xs text-slate-300 font-sans mt-1 line-clamp-2">{doc.aiSummary}</p>
                  </div>

                  {/* Matched Passage Highlight (Section 22 requirement) */}
                  <div className="bg-gov-950 p-3 rounded border border-gov-850 font-mono text-xs text-slate-300">
                    <span className="text-[10px] text-blue-400 font-bold block mb-1">
                      MATCHED PASSAGE (Page 1):
                    </span>
                    <p className="italic text-slate-300 text-[11px]">
                      "...{doc.ocrText?.substring(0, 200)}..."
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-gov-800 pt-3 text-xs font-mono">
                    <span className="text-slate-400">Owner: {doc.ownerName}</span>
                    <Link
                      href={`/documents/${doc.id}`}
                      className="px-3 py-1 bg-gov-850 hover:bg-gov-800 border border-gov-700 text-slate-200 rounded text-xs font-bold flex items-center gap-1"
                    >
                      Open Document <ChevronRight className="w-3.5 h-3.5 text-gold-400" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
