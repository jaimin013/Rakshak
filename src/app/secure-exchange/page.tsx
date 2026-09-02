'use client';

import React, { useState, useEffect } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { secureExchangeService } from '@/lib/services/secureExchangeService';
import { authStore } from '@/lib/services/authStore';
import { SecureDisclosurePackage } from '@/types';
import { Share2, Plus, Lock, Clock, ShieldCheck, X, FileText } from 'lucide-react';

export default function SecureExchangePage() {
  const [packages, setPackages] = useState<SecureDisclosurePackage[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form states for new package
  const [recipientName, setRecipientName] = useState('Registrar, High Court of Gujarat');
  const [recipientEmail, setRecipientEmail] = useState('registrar-judicial@gujarathighcourt.gov.in');
  const [recipientOrg, setRecipientOrg] = useState('Hon\'ble High Court Bench 4');
  const [watermark, setWatermark] = useState('CONFIDENTIAL COURT DISCLOSURE - HIGH COURT BENCH 4');
  const [expHours, setExpHours] = useState('48');
  const [allowDownload, setAllowDownload] = useState(false);

  useEffect(() => {
    setPackages(secureExchangeService.getPackages());
    const unsub = secureExchangeService.subscribe(() => {
      setPackages(secureExchangeService.getPackages());
    });
    return unsub;
  }, []);

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentUser = authStore.getCurrentUser();
    await secureExchangeService.createPackage(
      'CR-2026-005821',
      'Operation Safeguard — Vehicle Theft Network',
      recipientName,
      recipientEmail,
      recipientOrg,
      parseInt(expHours),
      watermark,
      true,
      allowDownload,
      ['DOC-RAK-82931', 'DOC-RAK-82934', 'DOC-RAK-82936', 'DOC-RAK-82937'],
      currentUser
    );
    setShowCreateModal(false);
  };

  const handleRevoke = async (pkgId: string) => {
    const currentUser = authStore.getCurrentUser();
    await secureExchangeService.revokePackage(pkgId, currentUser);
  };

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Secure Judicial Disclosure Exchange" />

        <main className="p-6 space-y-6">
          {/* Header Bar */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 flex items-center justify-between shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/40 flex items-center justify-center text-gold-400">
                <Share2 className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Court & Prosecution Secure Exchange
                </h1>
                <p className="text-xs text-slate-400">
                  Expiring, watermarked, MFA-protected disclosure packages for judicial proceedings
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-2 shadow-md"
            >
              <Plus className="w-4 h-4" />
              Create Disclosure Package
            </button>
          </div>

          {/* Active Disclosure Packages Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
            {packages.map((pkg) => (
              <div key={pkg.id} className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                  <span className="font-bold text-gold-400 text-sm">{pkg.packageId}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    pkg.status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'
                  }`}>
                    {pkg.status}
                  </span>
                </div>

                <div className="space-y-1.5 font-sans">
                  <span className="text-[10px] text-slate-400 font-mono block uppercase">Recipient Institution</span>
                  <h3 className="text-sm font-bold text-slate-100">{pkg.recipientOrganization}</h3>
                  <p className="text-xs text-slate-300">{pkg.recipientName} ({pkg.recipientEmail})</p>
                </div>

                <div className="bg-gov-950 p-3 rounded border border-gov-850 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Case Reference:</span>
                    <span className="font-bold text-slate-200">{pkg.caseId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Included Documents:</span>
                    <span className="font-bold text-gold-400">{pkg.documentIds.length} Evidence Files</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Expiration Date:</span>
                    <span className="font-bold text-amber-400">{pkg.expiresAt}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Watermark Status:</span>
                    <span className="text-emerald-400 font-bold">Dynamic Watermark Active ✓</span>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-gov-800 pt-3">
                  <span className="text-[10px] text-slate-400">Opened {pkg.accessCount} times • {pkg.downloadCount} Downloads</span>
                  {pkg.status === 'ACTIVE' && (
                    <button
                      onClick={() => handleRevoke(pkg.id)}
                      className="px-2.5 py-1 bg-rose-950 hover:bg-rose-900 text-rose-400 border border-rose-800 rounded text-[10px] font-bold"
                    >
                      Revoke Package
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-gov-900 border border-gov-700 rounded-lg max-w-lg w-full shadow-2xl overflow-hidden">
            <div className="p-4 bg-gov-950 border-b border-gov-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-100 font-mono">
                CREATE SECURE JUDICIAL DISCLOSURE PACKAGE
              </h3>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePackage} className="p-6 space-y-4 text-xs font-mono">
              <div>
                <label className="block text-slate-300 mb-1 font-bold">RECIPIENT INSTITUTION / COURT</label>
                <input
                  type="text"
                  value={recipientOrg}
                  onChange={(e) => setRecipientOrg(e.target.value)}
                  className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-bold">RECIPIENT NAME</label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-bold">RECIPIENT EMAIL</label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-bold">DYNAMIC DRAFT WATERMARK TEXT</label>
                <input
                  type="text"
                  value={watermark}
                  onChange={(e) => setWatermark(e.target.value)}
                  className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-bold">EXPIRATION DURATION</label>
                  <select
                    value={expHours}
                    onChange={(e) => setExpHours(e.target.value)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                  >
                    <option value="24">24 Hours</option>
                    <option value="48">48 Hours</option>
                    <option value="72">72 Hours</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-bold">ALLOW FILE DOWNLOAD</label>
                  <select
                    value={allowDownload ? 'TRUE' : 'FALSE'}
                    onChange={(e) => setAllowDownload(e.target.value === 'TRUE')}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded p-2 focus:border-gold-500 outline-none"
                  >
                    <option value="FALSE">View-Only (No Download)</option>
                    <option value="TRUE">Allow Download</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                Generate & Anchor Disclosure Package
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
