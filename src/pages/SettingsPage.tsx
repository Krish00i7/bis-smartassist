import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Languages,
  Loader2,
  RefreshCw,
  Server,
  SunMoon,
  Trash2,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { Select } from '../components/ui/Field';
import { ThemeSelector } from '../components/ui/ThemeToggle';
import { SignOutButton } from '../components/auth/SignOutButton';
import { useAuth } from '../context/AuthContext';
import { useAppState } from '../context/AppStateContext';
import { LANGUAGES, getLanguage } from '../data/languages';
import { APP_NAME, INDEPENDENCE_DISCLAIMER } from '../lib/brand';
import { getInitials } from '../lib/format';
import { cn } from '../lib/cn';

export function SettingsPage() {
  const { user, profile, profileLoading, profileError, refreshProfile, configured, configError } = useAuth();
  const { preferences, setLanguage, addActivity, resetLocalData } = useAppState();

  const [confirmClear, setConfirmClear] = useState(false);
  const [cleared, setCleared] = useState(false);

  function handleLanguageChange(code: string) {
    setLanguage(code);
    addActivity('settings', 'Changed answer language', getLanguage(code).label);
  }

  function handleClearData() {
    resetLocalData();
    setConfirmClear(false);
    setCleared(true);
  }

  const profileLoaded = !profileLoading && !profileError && profile?.source === 'profiles';

  const integrationRows = [
    {
      label: 'Supabase environment',
      value: configured ? 'Configured' : 'Not configured',
      ok: configured,
      hint: configured
        ? 'Project URL and publishable key are present in the public VITE_ environment variables.'
        : (configError ?? 'Add VITE_SUPABASE_URL and the publishable key to the environment, then restart.'),
    },
    {
      label: 'Authentication',
      value: configured ? 'Active' : 'Unavailable',
      ok: configured,
      hint: 'Email and password accounts use Supabase Auth. Sessions persist in this browser.',
    },
    {
      label: 'Profile table',
      value: profileLoading ? 'Loading…' : profileError ? 'Needs attention' : profileLoaded ? 'Connected' : 'Fallback',
      ok: profileLoaded,
      hint: profileError ?? 'Reading your own row from the profiles table under Row Level Security.',
    },
    {
      label: 'AI / RAG backend',
      value: 'Connected',
      ok: true,
      hint: 'Chat uses the kb-chat Edge Function with original guides, indexed sources, and verified catalogue records.',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Profile & Settings"
        description="View your Supabase account profile, choose the answer language, and check integration status."
      />

      <Notice tone="info" title="Account data and local data">
        Your profile, chat history, and saved guidance are stored in your Supabase account. Answer language,
        appearance, saved standards, comparison picks, and recent browser activity stay in this browser only.
      </Notice>

      <Notice tone="info" title="Independent academic project">
        {INDEPENDENCE_DISCLAIMER}
      </Notice>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="min-w-0 space-y-6">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-subtle px-5 py-4 sm:px-6">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                  <UserRound className="h-4 w-4 text-accent" aria-hidden="true" /> Profile
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Loaded from the profiles table in your existing Supabase project.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={refreshProfile} disabled={profileLoading}>
                {profileLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {profileLoading ? 'Loading…' : 'Refresh profile'}
              </Button>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              {profileError ? (
                <Notice tone="danger" title="Profile row could not be loaded">
                  {profileError} Basic details from your sign-in account are shown below instead.
                </Notice>
              ) : null}

              {profileLoading ? (
                <p className="flex items-center gap-2 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
                  Loading your profile from Supabase…
                </p>
              ) : (
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle">Full name</dt>
                    <dd className="mt-1 text-sm font-semibold text-ink">{profile?.fullName || 'Not set'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle">
                      Email address
                    </dt>
                    <dd className="mt-1 break-all text-sm font-semibold text-ink">
                      {profile?.email || user?.email || 'Not set'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle">Role</dt>
                    <dd className="mt-1.5 flex flex-wrap items-center gap-2">
                      <Badge tone={profile?.role ? 'brand' : 'neutral'}>{profile?.role ?? 'Not set'}</Badge>
                      <span className="text-xs text-ink-subtle">Read-only</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle">
                      Profile source
                    </dt>
                    <dd className="mt-1.5">
                      <Badge tone={profile?.source === 'profiles' ? 'success' : 'saffron'}>
                        {profile?.source === 'profiles' ? 'profiles table' : 'Sign-in account fallback'}
                      </Badge>
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-subtle">Account ID</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-ink-soft">{user?.id ?? '—'}</dd>
                  </div>
                </dl>
              )}

              <p className="rounded-xl border border-line bg-surface-muted px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
                Your role comes from the database and cannot be changed from this app. {APP_NAME} only reads your
                own row, so the existing Row Level Security policies on the profiles table are respected.
              </p>
            </div>
          </Card>

          <Card>
            <div className="border-b border-line-subtle px-5 py-4 sm:px-6">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                <Languages className="h-4 w-4 text-accent" aria-hidden="true" /> Preferences
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                The interface stays in English for now. This language will be used for assistant answers.
              </p>
            </div>
            <div className="p-5 sm:p-6">
              <Select
                id="settings-language"
                label="Answer language"
                value={preferences.language}
                onChange={(event) => handleLanguageChange(event.target.value)}
                hint="Used for new chats. You can still change the language for a single chat in the AI Assistant."
              >
                {LANGUAGES.map((language) => (
                  <option key={language.code} value={language.code}>
                    {language.label} — {language.native}
                  </option>
                ))}
              </Select>
              <p className="mt-3 text-xs text-ink-subtle">Changes are saved locally as you select them.</p>
            </div>
          </Card>

          <Card>
            <div className="border-b border-line-subtle px-5 py-4 sm:px-6">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                <SunMoon className="h-4 w-4 text-accent" aria-hidden="true" /> Appearance
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Choose a theme for every page. System follows your device appearance setting and reacts when it
                changes.
              </p>
            </div>
            <div className="p-5 sm:p-6">
              <ThemeSelector />
            </div>
          </Card>

        </div>

        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="font-display text-base font-bold text-ink">Account</h2>
            <div className="mt-4 flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                {getInitials(profile?.fullName ?? '')}
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-base font-bold text-ink">
                  {profile?.fullName || 'Account'}
                </p>
                <p className="truncate text-xs text-ink-muted">{profile?.email || user?.email || '—'}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge tone="success">Signed in</Badge>
              <Badge tone="outline">Supabase Auth</Badge>
              {profile?.role ? <Badge tone="brand">{profile.role}</Badge> : null}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Your session is stored in this browser, survives page refreshes, and refreshes automatically. Signing
              out ends this session and clears local preview data.
            </p>
            <SignOutButton variant="secondary" size="md" fullWidth className="mt-4" />
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Server className="h-4 w-4 text-accent" aria-hidden="true" /> Integration readiness
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Connected to your Supabase project for authentication, profiles, the standards catalogue, saved
              guidance, and chat history. Row Level Security keeps user data private.
            </p>
            <ul className="mt-4 space-y-4">
              {integrationRows.map((row) => (
                <li key={row.label} className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                      row.ok ? 'bg-emerald-500' : 'bg-saffron-400',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="text-sm font-semibold text-ink">{row.label}</p>
                      <Badge tone={row.ok ? 'success' : 'neutral'}>{row.value}</Badge>
                    </div>
                    <p className="mt-1 break-words text-xs leading-relaxed text-ink-muted">{row.hint}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-surface-muted px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>
                Only the publishable (anon) key is used in the browser. Never put a secret or service-role key in a
                VITE_ variable, because Vite bundles those values into the frontend.
              </span>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-base font-bold text-ink">Local browser data</h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              Clear the saved standards, comparison picks, recent browser activity, and answer language stored in
              this browser. Chats and saved guidance in your account stay in Supabase.
            </p>
            <div className="mt-4">
              {confirmClear ? (
                <div className="rounded-xl border border-danger-line bg-danger-soft/60 p-3">
                  <p className="text-xs font-semibold leading-relaxed text-danger-strong">
                    Remove local browser data? Your account, chats, and saved guidance stay in Supabase.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="danger" size="sm" onClick={handleClearData}>
                      Yes, clear everything
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setConfirmClear(true);
                    setCleared(false);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear local data
                </Button>
              )}
              {cleared ? (
                <p role="status" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-success">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Local browser data cleared.
                </p>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
