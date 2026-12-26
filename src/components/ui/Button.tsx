import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'soft' | 'saffron' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE =
  'inline-flex shrink-0 items-center justify-center rounded-xl font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 disabled:pointer-events-none disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700 focus-visible:ring-brand-500/35',
  secondary:
    'border border-line bg-surface text-ink-soft shadow-sm shadow-black/[0.03] hover:border-line-strong hover:bg-surface-muted hover:text-ink focus-visible:ring-brand-500/25',
  ghost: 'text-ink-soft hover:bg-surface-inset hover:text-ink focus-visible:ring-brand-500/25',
  soft: 'bg-brand-soft text-accent hover:bg-brand-soft-strong focus-visible:ring-brand-500/25',
  saffron: 'bg-saffron-400 text-brand-950 shadow-sm shadow-saffron-500/25 hover:bg-saffron-300 focus-visible:ring-saffron-500/35',
  danger: 'border border-danger-line bg-surface text-danger hover:bg-danger-soft focus-visible:ring-rose-500/25',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 gap-1.5 px-3.5 text-[13px]',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-12 gap-2 px-5 text-[15px]',
};

/** Class string for buttons and links that look like buttons. */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) {
  return cn(BASE, VARIANTS[variant], SIZES[size], className);
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({ variant = 'primary', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={buttonClasses(variant, size, className)} {...props} />;
}
