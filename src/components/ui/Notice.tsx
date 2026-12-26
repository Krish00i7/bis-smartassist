import type { ReactNode } from 'react';
import { FlaskConical, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { SAMPLE_NOTICE_TEXT, SAMPLE_NOTICE_TITLE } from '../../data/notices';
import { cn } from '../../lib/cn';

type NoticeTone = 'info' | 'sample' | 'neutral' | 'danger';

const TONES: Record<NoticeTone, { wrap: string; iconWrap: string; title: string; Icon: LucideIcon }> = {
  info: {
    wrap: 'border-brand-soft-line bg-brand-soft/60 text-ink-soft',
    iconWrap: 'bg-surface text-accent ring-brand-soft-line',
    title: 'text-accent-strong',
    Icon: Info,
  },
  sample: {
    wrap: 'border-warn-line/80 bg-warn-soft/70 text-ink-soft',
    iconWrap: 'bg-surface text-warn ring-warn-line',
    title: 'text-warn-strong',
    Icon: FlaskConical,
  },
  neutral: {
    wrap: 'border-line bg-surface-muted text-ink-soft',
    iconWrap: 'bg-surface text-ink-muted ring-line',
    title: 'text-ink',
    Icon: Info,
  },
  danger: {
    wrap: 'border-danger-line bg-danger-soft/70 text-danger-strong',
    iconWrap: 'bg-surface text-danger ring-danger-line',
    title: 'text-danger-strong',
    Icon: TriangleAlert,
  },
};

interface NoticeProps {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  icon?: LucideIcon;
  className?: string;
  action?: ReactNode;
}

export function Notice({ tone = 'info', title, children, icon, className, action }: NoticeProps) {
  const config = TONES[tone];
  const Icon = icon ?? config.Icon;
  return (
    <div
      role="note"
      className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm leading-relaxed', config.wrap, className)}
    >
      <span
        className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1', config.iconWrap)}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        {title ? <p className={cn('font-semibold', config.title)}>{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5', 'text-sm leading-relaxed')}>{children}</div> : null}
        {action ? <div className="mt-2.5">{action}</div> : null}
      </div>
    </div>
  );
}

interface SampleDataNoticeProps {
  className?: string;
  title?: string;
  children?: ReactNode;
}

/** Standard sample-data banner used on every page that shows placeholder content. */
export function SampleDataNotice({ className, title = SAMPLE_NOTICE_TITLE, children }: SampleDataNoticeProps) {
  return (
    <Notice tone="sample" className={className} title={title}>
      {children ?? SAMPLE_NOTICE_TEXT}
    </Notice>
  );
}
