import type { ReactNode } from 'react';
import { FlaskConical, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { SAMPLE_NOTICE_TEXT, SAMPLE_NOTICE_TITLE } from '../../data/notices';
import { cn } from '../../lib/cn';

type NoticeTone = 'info' | 'sample' | 'neutral' | 'danger';

const TONES: Record<NoticeTone, { wrap: string; iconWrap: string; title: string; Icon: LucideIcon }> = {
  info: {
    wrap: 'border-brand-100 bg-brand-50/60 text-slate-600',
    iconWrap: 'bg-white text-brand-600 ring-brand-100',
    title: 'text-brand-900',
    Icon: Info,
  },
  sample: {
    wrap: 'border-saffron-200/80 bg-saffron-50/70 text-slate-600',
    iconWrap: 'bg-white text-saffron-600 ring-saffron-200',
    title: 'text-saffron-900',
    Icon: FlaskConical,
  },
  neutral: {
    wrap: 'border-slate-200 bg-slate-50 text-slate-600',
    iconWrap: 'bg-white text-slate-500 ring-slate-200',
    title: 'text-slate-800',
    Icon: Info,
  },
  danger: {
    wrap: 'border-rose-200 bg-rose-50/70 text-rose-800',
    iconWrap: 'bg-white text-rose-600 ring-rose-200',
    title: 'text-rose-900',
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
