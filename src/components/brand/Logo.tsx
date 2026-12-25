import { useId } from 'react';
import { Link } from 'react-router-dom';
import { APP_NAME, APP_TAGLINE } from '../../lib/brand';
import { cn } from '../../lib/cn';

export function LogoMark({ className }: { className?: string }) {
  const gradientId = `bis-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 40 40" className={cn('h-9 w-9 shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#356df3" />
          <stop offset="1" stopColor="#1a41b8" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
      <path
        d="M11.5 20.8l5.4 5.4L28.5 14.6"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="31" cy="29.5" r="3.2" fill="#ffa726" />
    </svg>
  );
}

interface LogoProps {
  tone?: 'default' | 'light';
  compact?: boolean;
  className?: string;
  to?: string;
}

export function Logo({ tone = 'default', compact = false, className, to }: LogoProps) {
  const content = (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            'whitespace-nowrap font-display text-[16px] font-extrabold tracking-tight',
            tone === 'light' ? 'text-white' : 'text-slate-900',
          )}
        >
          <span className={tone === 'light' ? 'text-saffron-300' : 'text-brand-600'}>BIS</span> SmartAssist
        </span>
        {!compact ? (
          <span
            className={cn(
              'mt-1 whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.12em]',
              tone === 'light' ? 'text-white/55' : 'text-slate-400',
            )}
          >
            {APP_TAGLINE}
          </span>
        ) : null}
      </span>
    </span>
  );

  if (to) {
    return (
      <Link
        to={to}
        aria-label={`${APP_NAME} home`}
        className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30"
      >
        {content}
      </Link>
    );
  }
  return content;
}
