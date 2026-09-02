import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import type { Classification } from '@/lib/authz/classification';

const badgeVariants = cva(
  'inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-muted text-muted-foreground',
        verified: 'border-verified/30 bg-verified/10 text-verified',
        breached: 'border-breached/30 bg-breached/10 text-breached',
        pending: 'border-pending/30 bg-pending/10 text-pending',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

/**
 * Classification is shown as a plain label, never as an alarm colour. A
 * RESTRICTED document is not a problem; it is a document with a rule. Colour in
 * this system is reserved for integrity state.
 */
export function ClassificationBadge({ classification }: { classification: Classification }) {
  return (
    <Badge tone="neutral" className="font-mono uppercase tracking-wide">
      {classification.replace('_', ' ')}
    </Badge>
  );
}
