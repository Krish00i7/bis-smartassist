import { useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { Button, type ButtonSize, type ButtonVariant } from '../ui/Button';
import { useLogout } from '../../hooks/useLogout';
import { cn } from '../../lib/cn';

interface SignOutButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  label?: string;
  compact?: boolean;
  fullWidth?: boolean;
  className?: string;
}

/** Sign-out button that shows loading and error states. */
export function SignOutButton({
  variant = 'secondary',
  size = 'sm',
  label = 'Sign out',
  compact = false,
  fullWidth = false,
  className,
}: SignOutButtonProps) {
  const { logout, loggingOut } = useLogout();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    const message = await logout();
    if (message) setError(message);
  }

  return (
    <span className={cn('inline-flex flex-col items-stretch gap-1.5', fullWidth && 'flex w-full', className)}>
      <Button
        variant={variant}
        size={size}
        onClick={() => {
          void handleClick();
        }}
        disabled={loggingOut}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
        className={cn(compact && 'h-8 w-8 px-0', fullWidth && !compact && 'w-full')}
      >
        {loggingOut ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-4 w-4" aria-hidden="true" />
        )}
        {compact ? null : loggingOut ? 'Signing out…' : label}
      </Button>
      {error ? (
        <span role="alert" className="text-xs font-medium leading-relaxed text-rose-600">
          {error}
        </span>
      ) : null}
    </span>
  );
}
