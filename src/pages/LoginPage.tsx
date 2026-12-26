import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { AuthShell } from '../components/layout/AuthShell';
import { Button, buttonClasses } from '../components/ui/Button';
import { Input } from '../components/ui/Field';
import { Notice } from '../components/ui/Notice';
import { useAuth } from '../context/AuthContext';
import { safeRedirectPath } from '../lib/auth';
import { APP_NAME } from '../lib/brand';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { signIn, resendVerification, configured, configError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const target = safeRedirectPath((location.state as { from?: string } | null)?.from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim()) nextErrors.email = 'Enter your email address.';
    else if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setFormError(null);
    setEmailNotConfirmed(false);
    setResendFeedback(null);
    setSubmitting(true);
    const outcome = await signIn(email, password);
    setSubmitting(false);

    if (outcome.error) {
      setFormError(outcome.error);
      setEmailNotConfirmed(outcome.emailNotConfirmed);
      return;
    }
    navigate(target, { replace: true });
  }

  async function handleResend() {
    if (resending) return;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setErrors((prev) => ({
        ...prev,
        email: 'Enter your email address first, then resend the verification email.',
      }));
      return;
    }
    setResending(true);
    setResendFeedback(null);
    const { error } = await resendVerification(email);
    setResending(false);
    if (error) {
      setResendFeedback({ tone: 'error', text: error });
    } else {
      setResendFeedback({
        tone: 'success',
        text: `If ${email.trim()} is registered and not verified yet, a new verification email is on its way. Check your spam folder too.`,
      });
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to reach your saved standards, conversations, and preferences."
      footer={
        <>
          New to {APP_NAME}?{' '}
          <Link to="/register" state={{ from: target }} className="font-semibold text-accent hover:text-accent-strong">
            Create an account
          </Link>
        </>
      }
    >
      {!configured ? (
        <>
          <Notice tone="danger" title="Authentication is not configured">
            {configError ?? 'Supabase is not configured.'}
          </Notice>
          <Link to="/" className={buttonClasses('secondary', 'md', 'mt-4 w-full')}>
            Back to home
          </Link>
        </>
      ) : (
        <>
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {formError ? (
              <div className="space-y-2.5">
                <Notice tone="danger" title="Could not sign in">
                  {formError}
                </Notice>
                {emailNotConfirmed ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void handleResend();
                    }}
                    disabled={resending}
                  >
                    {resending ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    )}
                    {resending ? 'Sending…' : 'Resend verification email'}
                  </Button>
                ) : null}
                {resendFeedback ? (
                  <p
                    role="status"
                    className={
                      resendFeedback.tone === 'success'
                        ? 'text-xs font-medium leading-relaxed text-success'
                        : 'text-xs font-medium leading-relaxed text-danger'
                    }
                  >
                    {resendFeedback.text}
                  </p>
                ) : null}
              </div>
            ) : null}

            <Input
              id="login-email"
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              leadingIcon={Mail}
              value={email}
              disabled={submitting}
              onChange={(event) => {
                setEmail(event.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
              error={errors.email}
            />

            <Input
              id="login-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              leadingIcon={Lock}
              value={password}
              disabled={submitting}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
              }}
              error={errors.password}
              trailing={
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-subtle transition hover:bg-surface-inset hover:text-ink-soft"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Signing in…
                </>
              ) : (
                'Sign in'
              )}
            </Button>
          </form>

          <p className="mt-5 flex items-start gap-2 rounded-xl bg-surface-muted px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Sign-in is handled by Supabase Auth on the existing project. Your password is sent only to Supabase and
              is never stored by {APP_NAME}.
            </span>
          </p>
        </>
      )}
    </AuthShell>
  );
}
