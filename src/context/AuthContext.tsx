import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured, supabaseConfigError } from '../lib/supabase';
import { mapAuthError } from '../lib/auth';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  /** Read-only role from the profiles table. Never read from user metadata. */
  role: string | null;
  source: 'profiles' | 'fallback';
}

export interface SignInOutcome {
  error: string | null;
  emailNotConfirmed: boolean;
}

export interface SignUpOutcome {
  error: string | null;
  needsEmailVerification: boolean;
  alreadyRegistered: boolean;
}

export interface SimpleOutcome {
  error: string | null;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  profileLoading: boolean;
  profileError: string | null;
  authLoading: boolean;
  configured: boolean;
  configError: string | null;
  signIn: (email: string, password: string) => Promise<SignInOutcome>;
  signUp: (fullName: string, email: string, password: string) => Promise<SignUpOutcome>;
  resendVerification: (email: string) => Promise<SimpleOutcome>;
  signOut: () => Promise<SimpleOutcome>;
  refreshProfile: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function pickString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/** Basic identity from the auth user. Used until the profiles row loads or if it cannot be read. */
function buildFallbackProfile(user: User): UserProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email ?? '';
  const name = pickString(meta.full_name, meta.name, email ? email.split('@')[0] : '', 'Account');
  return { id: user.id, fullName: name, email, role: null, source: 'fallback' };
}

function buildTableProfile(user: User, row: Record<string, unknown>): UserProfile {
  const fallback = buildFallbackProfile(user);
  return {
    id: user.id,
    fullName: pickString(row.full_name, row.name, fallback.fullName),
    email: pickString(row.email, user.email ?? '', fallback.email),
    role: pickString(row.role) || null,
    source: 'profiles',
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileTick, setProfileTick] = useState(0);

  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Restore the persisted session and listen for auth changes.
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let cancelled = false;

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) console.warn('Could not restore the Supabase session:', error.message);
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
        setAuthLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('Could not restore the Supabase session:', error);
        setAuthLoading(false);
      });

    const { data: subscription } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setAuthLoading(false);
    });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const userId = user?.id ?? null;

  // Fetch the signed-in user's own profile row. Row Level Security applies.
  useEffect(() => {
    const client = getSupabaseClient();
    const activeUser = userRef.current;

    if (!client || !userId || !activeUser) {
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return;
    }

    let cancelled = false;
    setProfile(null);
    setProfileError(null);
    setProfileLoading(true);

    void (async () => {
      try {
        const { data, error } = await client
          .from('profiles')
          .select('*')
          .eq('id', activeUser.id)
          .maybeSingle();

        if (cancelled) return;

        if (error) {
          setProfile(null);
          setProfileError(error.message || 'Could not load your profile from the profiles table.');
        } else if (!data) {
          setProfile(null);
          setProfileError(
            'No profile row was found for this account yet. If you just registered, wait a moment and refresh.',
          );
        } else {
          setProfile(buildTableProfile(activeUser, data as Record<string, unknown>));
          setProfileError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setProfile(null);
          setProfileError(error instanceof Error ? error.message : 'Could not load your profile.');
        }
      } finally {
        if (!cancelled) setProfileLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, profileTick]);

  const refreshProfile = useCallback(() => {
    setProfileTick((value) => value + 1);
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<SignInOutcome> => {
    const client = getSupabaseClient();
    if (!client) {
      return { error: supabaseConfigError ?? 'Supabase is not configured.', emailNotConfirmed: false };
    }
    const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      const emailNotConfirmed = /email not confirmed/i.test(error.message ?? '');
      return { error: mapAuthError(error.message), emailNotConfirmed };
    }
    if (!data.session) {
      return {
        error: 'Sign-in did not return a session. Check the email confirmation setting in your Supabase project.',
        emailNotConfirmed: false,
      };
    }
    return { error: null, emailNotConfirmed: false };
  }, []);

  const signUp = useCallback(
    async (fullName: string, email: string, password: string): Promise<SignUpOutcome> => {
      const client = getSupabaseClient();
      if (!client) {
        return {
          error: supabaseConfigError ?? 'Supabase is not configured.',
          needsEmailVerification: false,
          alreadyRegistered: false,
        };
      }

      // Pass the full name as signup metadata so the existing database trigger
      // can create the matching row in the profiles table.
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() } },
      });

      if (error) {
        return {
          error: mapAuthError(error.message),
          needsEmailVerification: false,
          alreadyRegistered: false,
        };
      }

      if (data.session) {
        // Email confirmation is disabled in the project: the user is signed in.
        return { error: null, needsEmailVerification: false, alreadyRegistered: false };
      }

      const identities = data.user?.identities;
      const alreadyRegistered = Array.isArray(identities) && identities.length === 0;

      return { error: null, needsEmailVerification: true, alreadyRegistered };
    },
    [],
  );

  const resendVerification = useCallback(async (email: string): Promise<SimpleOutcome> => {
    const client = getSupabaseClient();
    if (!client) return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    const { error } = await client.auth.resend({ type: 'signup', email: email.trim() });
    return { error: error ? mapAuthError(error.message) : null };
  }, []);

  const signOut = useCallback(async (): Promise<SimpleOutcome> => {
    const client = getSupabaseClient();
    if (!client) return { error: supabaseConfigError ?? 'Supabase is not configured.' };
    const { error } = await client.auth.signOut();
    if (error) return { error: mapAuthError(error.message) };
    setSession(null);
    setUser(null);
    setProfile(null);
    return { error: null };
  }, []);

  const effectiveProfile = useMemo<UserProfile | null>(() => {
    if (!user) return null;
    return profile ?? buildFallbackProfile(user);
  }, [user, profile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile: effectiveProfile,
      profileLoading,
      profileError,
      authLoading,
      configured: isSupabaseConfigured,
      configError: supabaseConfigError,
      signIn,
      signUp,
      resendVerification,
      signOut,
      refreshProfile,
    }),
    [
      user,
      session,
      effectiveProfile,
      profileLoading,
      profileError,
      authLoading,
      signIn,
      signUp,
      resendVerification,
      signOut,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
