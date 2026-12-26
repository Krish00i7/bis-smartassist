import type { HTMLAttributes } from 'react';
import { FlaskConical } from 'lucide-react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'neutral' | 'brand' | 'saffron' | 'outline' | 'success';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-inset text-ink-soft',
  brand: 'bg-brand-soft text-accent',
  saffron: 'bg-warn-soft text-warn-strong ring-1 ring-inset ring-warn-line/70',
  outline: 'border border-line bg-surface text-ink-soft',
  success: 'bg-success-soft text-success',
};

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none',
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Marks every placeholder record in the interface. */
export function SampleBadge({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Badge tone="saffron" className={className}>
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      {compact ? 'Sample' : 'Sample data'}
    </Badge>
  );
}
