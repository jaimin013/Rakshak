import { AlertTriangle, CheckCircle2, Circle, Clock } from 'lucide-react';
import type { DeadlineRow } from '@/lib/bnss/deadlines';
import { Card } from '@/components/ui/card';

const PRESENTATION = {
  BREACHED: { icon: AlertTriangle, tone: 'text-breached', label: 'Breached' },
  DUE_SOON: { icon: Clock, tone: 'text-pending', label: 'Due soon' },
  PENDING: { icon: Circle, tone: 'text-muted-foreground', label: 'Pending' },
  SATISFIED: { icon: CheckCircle2, tone: 'text-verified', label: 'Satisfied' },
} as const;

/**
 * The statutory clock.
 *
 * Every row cites the section it rests on, because an officer told "this is due
 * in six days" will reasonably want to know on whose authority — and because a
 * deadline presented without its basis is indistinguishable from a deadline the
 * software invented.
 */
export function DeadlineList({ deadlines }: { deadlines: DeadlineRow[] }) {
  if (deadlines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No statutory deadlines recorded for this case.
      </p>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {deadlines.map((deadline) => {
        const { icon: Icon, tone, label } = PRESENTATION[deadline.status];

        return (
          <li key={deadline.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} aria-hidden />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-medium">{deadline.description}</span>
                <span className={`text-xs ${tone}`}>{label}</span>
              </div>

              <p className="mt-0.5 text-xs text-muted-foreground">
                {deadline.basisSection} · due{' '}
                {deadline.dueAt.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
                {deadline.status === 'SATISFIED' && deadline.satisfiedAt
                  ? ` · filed ${deadline.satisfiedAt.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}`
                  : deadline.status === 'BREACHED'
                    ? ` · ${Math.abs(deadline.daysRemaining)} day${Math.abs(deadline.daysRemaining) === 1 ? '' : 's'} overdue`
                    : ` · ${deadline.daysRemaining} day${deadline.daysRemaining === 1 ? '' : 's'} remaining`}
              </p>

              {deadline.purpose ? (
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {deadline.purpose}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The case dashboard widget. Silent when nothing needs attention — a card that
 * always shows a number trains people to stop reading it.
 */
export function DeadlineWidget({
  summary,
}: {
  summary: { breached: number; dueSoon: number; pending: number; satisfied: number };
}) {
  const needsAttention = summary.breached > 0 || summary.dueSoon > 0;

  return (
    <Card
      className={`p-4 ${
        summary.breached > 0
          ? 'border-breached/30 bg-breached/5'
          : summary.dueSoon > 0
            ? 'border-pending/30 bg-pending/5'
            : ''
      }`}
    >
      <p className="text-sm font-medium">Statutory clock</p>

      {needsAttention ? (
        <p className="mt-1 text-sm">
          {summary.breached > 0 ? (
            <span className="font-medium text-breached">
              {summary.breached} breached
            </span>
          ) : null}
          {summary.breached > 0 && summary.dueSoon > 0 ? ', ' : ''}
          {summary.dueSoon > 0 ? (
            <span className="text-pending">{summary.dueSoon} due soon</span>
          ) : null}
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          {summary.pending} pending, {summary.satisfied} satisfied. Nothing overdue.
        </p>
      )}

      <p className="mt-2 text-xs text-muted-foreground">Under the BNSS, 2023</p>
    </Card>
  );
}
