'use client';

import React, { useState } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { SEED_CASES } from '@/lib/seedData';
import { Case, CaseStatus, CasePriority, CaseClassification } from '@/types';
import Link from 'next/link';
import { FolderKanban, Search, Plus, Filter, Lock, ChevronRight, ShieldCheck, FileText } from 'lucide-react';
import { ClassificationBadge } from '@/components/common/SecurityBadge';

export default function CasesListPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const filteredCases = SEED_CASES.filter(c => {
    const matchesSearch = c.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          c.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          c.caseType.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Investigation Case Workspaces" />

        <main className="p-6 space-y-6">
          {/* Header Controls Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-gov-900 p-4 border border-gov-800 rounded-lg shadow-lg">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/40 flex items-center justify-center text-gold-400">
                <FolderKanban className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Central Case Repository
                </h1>
                <p className="text-xs text-slate-400">
                  Role-based evidence workspaces & secure judicial investigation files
                </p>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter cases by ID, title, or IPC type..."
                  className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-3 py-1.5 pl-8 text-xs focus:border-gold-500 outline-none font-mono"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-gov-950 border border-gov-750 text-slate-200 rounded px-3 py-1.5 text-xs focus:border-gold-500 outline-none font-mono"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="UNDER_REVIEW">UNDER REVIEW</option>
                <option value="AWAITING_FORENSICS">AWAITING FORENSICS</option>
                <option value="PROSECUTION">PROSECUTION</option>
              </select>
            </div>
          </div>

          {/* Cases Table / Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredCases.map((c) => (
              <div
                key={c.id}
                className="bg-gov-900 border border-gov-800 hover:border-gold-500/50 rounded-lg p-5 space-y-3 shadow-xl transition-all flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-gold-400 bg-gov-950 px-2 py-0.5 rounded border border-gov-800">
                      {c.id}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                        c.status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                        c.status === 'PROSECUTION' ? 'bg-blue-950 text-blue-400 border border-blue-800' :
                        'bg-amber-950 text-amber-400 border border-amber-800'
                      }`}>
                        {c.status}
                      </span>
                      <ClassificationBadge classification={c.classification} />
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-slate-100 hover:text-gold-400 transition-colors">
                    <Link href={`/cases/${c.id}`}>{c.title}</Link>
                  </h3>
                  <p className="text-xs text-slate-400 line-clamp-2">{c.description}</p>
                </div>

                <div className="border-t border-gov-800 pt-3 space-y-2">
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-300">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">Lead Officer</span>
                      <span className="font-semibold text-slate-200">{c.leadOfficerName}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">Investigating Unit</span>
                      <span className="font-semibold text-slate-200 truncate block">{c.investigatingUnit}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        {c.documentCount} Documents
                      </span>
                      <span className="flex items-center gap-1 text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    </div>

                    <Link
                      href={`/cases/${c.id}`}
                      className="px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-700 text-slate-100 text-xs font-bold rounded transition-colors flex items-center gap-1 shadow-sm"
                    >
                      Workspace <ChevronRight className="w-3.5 h-3.5 text-gold-400" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
