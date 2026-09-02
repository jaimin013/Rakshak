'use client';

import React from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { Bell, ShieldAlert, FileText, Lock, CheckCircle2, Clock } from 'lucide-react';

export default function NotificationsPage() {
  const notifications = [
    {
      id: 'NOTIF-1',
      title: 'New Emergency Access Request Submitted',
      description: 'Insp. Rajesh Sharma requested Emergency Break-Glass access for Court Search Warrant DOC-RAK-82938.',
      timestamp: 'Today, 12:10 hrs',
      type: 'ALERT',
      read: false,
    },
    {
      id: 'NOTIF-2',
      title: 'Gujarat FSL Forensic Report Received',
      description: 'Dr. Ananya Swaminathan uploaded final hardware EEPROM extraction report FSL_REPORT_GJ_82931.pdf.',
      timestamp: 'Today, 11:38 hrs',
      type: 'INFO',
      read: false,
    },
    {
      id: 'NOTIF-3',
      title: 'Supervisory Approval Required',
      description: 'Charge Sheet Draft v2 for Operation Safeguard awaiting SP Vikramaditya Varma approval prior to magistrate filing.',
      timestamp: 'Today, 09:15 hrs',
      type: 'ACTION',
      read: true,
    },
    {
      id: 'NOTIF-4',
      title: 'Cryptographic Ledger Verification Complete',
      description: 'Automated 24-hour verification cycle completed for 32 case documents. 100% SHA-256 match confirmed.',
      timestamp: 'Yesterday, 23:00 hrs',
      type: 'SUCCESS',
      read: true,
    }
  ];

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="System Operational Notifications" />

        <main className="p-6 space-y-6">
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 flex items-center justify-between shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/40 flex items-center justify-center text-gold-400">
                <Bell className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Operational Alerts & System Notifications
                </h1>
                <p className="text-xs text-slate-400">
                  Real-time security events, access requests, and forensic report transfers
                </p>
              </div>
            </div>
          </div>

          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-3 shadow-xl">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-lg border flex items-start justify-between gap-4 font-mono text-xs ${
                  !n.read ? 'bg-gov-950 border-gold-500/40' : 'bg-gov-850/50 border-gov-800'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-100">{n.title}</span>
                    {!n.read && (
                      <span className="px-1.5 py-0.2 bg-gold-500 text-gov-950 text-[9px] font-bold rounded">
                        NEW
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300 font-sans text-xs">{n.description}</p>
                  <span className="text-[10px] text-slate-400 block pt-1">{n.timestamp}</span>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
