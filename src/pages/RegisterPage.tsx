import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Lock, Mail, MailCheck, ShieldCheck, User } from 'lucide-react';
import { AuthShell } from '../components/layout/AuthShell';
import { Button, buttonClasses } from '../components/ui/Button';
import { Input } from '../components/ui/Field';
import { Notice } from '../components/ui/Notice';
import { useAuth } from '../context/AuthContext';
import { safeRedirectPath } from '../lib/auth';
import { APP_NAME } from '../lib/brand';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface RegisterErrors {
  name?: string;
  email?: string;
  password?: string;
  confirm?: string;
}

interface VerifyState {
  email: string;
  alreadyRegistered: boolean;
}

export function RegisterPage() {
  const { signUp, resendVerification, configured, configError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const target = safeRedirectPath((location.state as { from?: string } | null)?.from);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [verifyState, setVerifyState] = useState<VerifyState | null>(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: RegisterErrors = {};
    if (!name.trim()) nextErrors.name = 'Enter your full name.';
    if (!email.trim()) nextErrors.email = 'Enter your email address.';
    else if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Create a password.';
    else if (password.length < 8) nextErrors.password = 'Use at least 8 characters.';
    if (!confirm) nextErrors.confirm = 'Confirm your password.';
    else if (confirm !== password) nextErrors.confirm = 'Passwords do not match.';

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setFormError(null);
    setSubmitting(true);
    const outcome = await signUp(name, email, password);
    setSubmitting(false);

    if (outcome.error) {
      setFormError(outcome.error);
      return;
    }

    if (outcome.needsEmailVerification) {
      setVerifyState({ email: email.trim(), alreadyRegistered: outcome.alreadyRegistered });
      setPassword('');
      setConfirm('');
      setResendFeedback(null);
      return;
    }

    // Email confirmation is disabled in the project: the account is already signed in.
    navigate(target, { replace: true });
  }

  async function handleResend() {
    if (!verifyState || resending) return;
    setResending(true);
    setResendFeedback(null);
    const { error } = await resendVerification(verifyState.email);
    setResending(false);
    if (error) {
      setResendFeedback({ tone: 'error', text: error });
    } else {
      setResendFeedback({
        tone: 'success',
        text: `A new verification email was requested for ${verifyState.email}. Check your inbox and spam folder.`,
      });
    }
  }

  function resetForm() {
    setVerifyState(null);
    setFormError(null);
    setResendFeedback(null);
    setName('');
    setEmail('');
    setPassword('');
    setConfirm('');
    setErrors({});
  }

  const passwordToggle = (
    <button
      type="button"
      onClick={() => setShowPassword((value) => !value)}
      aria-label={showPassword ? 'Hide password' : 'Show password'}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-subtle transition hover:bg-surface-inset hover:text-ink-soft"
    >
      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  return (
    <AuthShell
      title="Create your account"
      subtitle={`Register with your email address to set up your ${APP_NAME} workspace.`}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={{ from: target }} className="font-semibold text-accent hover:text-accent-strong">
            Sign in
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
      ) : verifyState ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-brand-soft-line bg-brand-soft/60 p-5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface text-accent ring-1 ring-brand-soft-line">
              <MailCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-extrabold tracking-tight text-ink">
              {verifyState.alreadyRegistered
                ? 'Check your inbox or sign in'
                : 'Check your email to verify your account'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              {verifyState.alreadyRegistered ? (
                <>
                  An account may already exist for{' '}
                  <span className="font-semibold text-ink">{verifyState.email}</span>. Try signing in. If the
                  account is not verified yet, open the verification link in your inbox or resend the email below.
                </>
              ) : (
                <>
                  We sent a verification link to{' '}
                  <span className="font-semibold text-ink">{verifyState.email}</span>. Open the link in that
                  email to verify your address, then sign in. The link opens the page set as your Site URL in
                  Supabase.
                </>
              )}
            </p>
          </div>

          {resendFeedback ? (
            <Notice tone={resendFeedback.tone === 'error' ? 'danger' : 'info'}>{resendFeedback.text}</Notice>
          ) : null}

          <div className="flex flex-col gap-2.5">
            <Link to="/login" state={{ from: target }} className={buttonClasses('primary', 'lg', 'w-full')}>
              Go to sign in
            </Link>
            <Button
              variant="secondary"
              size="md"
              className="w-full"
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
            <Button variant="ghost" size="sm" onClick={resetForm}>
              Use a different email
            </Button>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">
            Did not get the email? Check your spam or promotions folder. Delivery can take a minute.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError ? (
            <Notice tone="danger" title="Could not create account">
              {formError}
            </Notice>
          ) : null}

          <Input
            id="register-name"
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="For example, Asha Sharma"
            leadingIcon={User}
            value={name}
            disabled={submitting}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            error={errors.name}
          />

          <Input
            id="register-email"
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="register-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="8+ characters"
              leadingIcon={Lock}
              value={password}
              disabled={submitting}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
              }}
              error={errors.password}
              trailing={passwordToggle}
            />
            <Input
              id="register-confirm"
              label="Confirm password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Repeat password"
              leadingIcon={Lock}
              value={confirm}
              disabled={submitting}
              onChange={(event) => {
                setConfirm(event.target.value);
                if (errors.confirm) setErrors((prev) => ({ ...prev, confirm: undefined }));
              }}
              error={errors.confirm}
            />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Creating account…
              </>
            ) : (
              'Create account'
            )}
          </Button>

          <p className="flex items-start gap-2 rounded-xl bg-surface-muted px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span>
              Accounts use Supabase Auth. Your full name is passed as signup metadata so the existing database
              trigger can create your profile. Your password is sent only to Supabase.
            </span>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
