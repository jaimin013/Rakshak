import {
  Activity,
  FileCheck,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Lock,
  Search,
  Settings,
  Share2,
  User,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Shown in the header when this route is active. */
  title: string;
  group: 'Operations' | 'Assurance' | 'Account';
}

/**
 * Single source of truth for navigation, header titles and the command palette,
 * so a new route can never appear in one and be missing from another.
 */
export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, title: 'Operational Command Dashboard', group: 'Operations' },
  { label: 'Cases', href: '/cases', icon: FolderKanban, title: 'Investigation Case Workspaces', group: 'Operations' },
  { label: 'Evidence Search', href: '/search', icon: Search, title: 'Global Intelligence Search', group: 'Operations' },
  { label: 'Disclosure Exchange', href: '/secure-exchange', icon: Share2, title: 'Secure Judicial Disclosure Exchange', group: 'Operations' },

  { label: 'Audit Trail', href: '/audit', icon: Activity, title: 'Cryptographic Audit Trail', group: 'Assurance' },
  { label: 'Access Requests', href: '/access-requests', icon: Lock, title: 'Access Control & Requests', group: 'Assurance' },
  { label: 'Verification Portal', href: '/verify', icon: FileCheck, title: 'Public Verification Portal', group: 'Assurance' },
  { label: 'Infrastructure', href: '/admin', icon: Settings, title: 'System Administration & Policy', group: 'Assurance' },

  { label: 'Notifications', href: '/notifications', icon: FileText, title: 'Operational Notifications', group: 'Account' },
  { label: 'Officer Profile', href: '/profile', icon: User, title: 'Officer Identity & Clearance', group: 'Account' },
];

export const NAV_GROUPS = ['Operations', 'Assurance', 'Account'] as const;

/** Resolves the header title for a path, including dynamic case/document routes. */
export function titleForPath(pathname: string): string {
  const caseMatch = /^\/cases\/([^/]+)/.exec(pathname);
  if (caseMatch) return `Case Workspace — ${decodeURIComponent(caseMatch[1])}`;

  const documentMatch = /^\/documents\/([^/]+)/.exec(pathname);
  if (documentMatch) return `Evidence Viewer — ${decodeURIComponent(documentMatch[1])}`;

  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact.title;

  const prefix = NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`));
  return prefix?.title ?? 'RAKSHAK';
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
