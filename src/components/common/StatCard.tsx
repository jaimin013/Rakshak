import type { LucideIcon } from 'lucide-react';

type Tone = 'neutral' | 'positive' | 'caution' | 'critical';

const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-slate-100',
  positive: 'text-emerald-400',
  caution: 'text-amber-400',
  critical: 'text-rose-400',
};

const TONE_ICON: Record<Tone, string> = {
  neutral: 'text-gold-400',
  positive: 'text-emerald-400',
  caution: 'text-amber-400',
  critical: 'text-rose-400',
};

export function StatCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'neutral',
  loading = false,
}: {
  label: string;
  value: string | number;
  caption: string;
  icon: LucideIcon;
  tone?: Tone;
  loading?: boolean;
}) {
  return (
    <div className="panel p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</span>
        <Icon className={`h-4 w-4 shrink-0 ${TONE_ICON[tone]}`} />
      </div>
      <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${TONE_TEXT[tone]}`}>
        {loading ? <span className="inline-block h-7 w-12 animate-pulse rounded bg-gov-800" /> : value}
      </p>
      <p className="mt-1 text-[11px] leading-snug text-slate-500">{caption}</p>
    </div>
  );
}
