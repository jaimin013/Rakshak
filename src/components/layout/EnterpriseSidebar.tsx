'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  Shield, 
  LayoutDashboard, 
  FolderKanban, 
  FileText, 
  Search, 
  FileCheck, 
  Share2, 
  Lock, 
  Activity, 
  User, 
  Settings, 
  Bell, 
  ShieldAlert,
  ExternalLink
} from 'lucide-react';

const NAV_ITEMS = [
  { label: 'Operational Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Cases & Workspaces', href: '/cases', icon: FolderKanban },
  { label: 'Evidence & Documents', href: '/cases/CR-2026-005821/documents', icon: FileText },
  { label: 'Global Intelligence Search', href: '/search', icon: Search },
  { label: 'Public Verification Portal', href: '/verify', icon: FileCheck },
  { label: 'Audit Trail Explorer', href: '/audit', icon: Activity },
  { label: 'Access Control & Requests', href: '/access-requests', icon: Lock },
  { label: 'Secure Disclosure Exchange', href: '/secure-exchange', icon: Share2 },
  { label: 'System Notifications', href: '/notifications', icon: Bell },
  { label: 'Officer Profile', href: '/profile', icon: User },
  { label: 'Admin & Policy Panel', href: '/admin', icon: Settings },
];

export const EnterpriseSidebar: React.FC = () => {
  const pathname = usePathname();

  return (
    <aside className="w-64 bg-gov-900 border-r border-gov-800 flex flex-col justify-between h-screen sticky top-0 select-none z-30 shrink-0">
      {/* Brand Header */}
      <div>
        <div className="p-4 border-b border-gov-800 flex items-center gap-3 bg-gov-950/80">
          <div className="w-9 h-9 rounded bg-gradient-to-br from-gold-500 to-amber-700 flex items-center justify-center shadow-gov-glow border border-gold-400/40">
            <Shield className="w-5 h-5 text-gov-950 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="font-extrabold tracking-wider text-slate-100 text-base font-mono">RAKSHAK</h1>
              <span className="text-[9px] font-bold px-1.5 py-0.2 bg-gold-500/20 text-gold-400 border border-gold-500/40 rounded">
                MVP
              </span>
            </div>
            <p className="text-[10px] text-slate-400 font-medium tracking-tight">
              Digital Evidence & Legal Platform
            </p>
          </div>
        </div>

        {/* Security Banner */}
        <div className="mx-3 mt-3 p-2 rounded bg-gov-850/80 border border-gov-700/60 flex items-center gap-2 text-[10px] text-slate-300">
          <ShieldAlert className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-mono text-[10px] leading-tight text-slate-300">
            MHA RESTRICTED NODE • SHA-256 LEDGER ACTIVE
          </span>
        </div>

        {/* Navigation Menu */}
        <nav className="p-3 space-y-1 mt-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-gov-800 text-gold-400 font-semibold border-l-2 border-gold-500 shadow-sm'
                    : 'text-slate-300 hover:bg-gov-850 hover:text-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-gold-400' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer System Status */}
      <div className="p-3 border-t border-gov-800 bg-gov-950 text-[10px] text-slate-400 space-y-1.5 font-mono">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
            Ledger Online
          </span>
          <span className="text-slate-400">v1.0.0</span>
        </div>
        <div className="text-slate-400 text-[9px] truncate">
          Node: NIC-GJ-SDC-04 • Fabric Active
        </div>
      </div>
    </aside>
  );
};
