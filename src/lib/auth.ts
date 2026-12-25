/** Auth helpers shared by the login, registration, and route guard screens. */

/**
 * The admin knowledge page expects the role stored in profiles.role to be
 * "admin" (case-insensitive). This helper does not change any role.
 */
export function isAdminRole(role: string | null | undefined): boolean {
  return role?.trim().toLowerCase() === 'admin';
}

/** Only allow internal application paths after sign-in. */
export function safeRedirectPath(from: unknown, fallback = '/app'): string {
  if (typeof from !== 'string') return fallback;
  if (!from.startsWith('/app') || from.startsWith('//')) return fallback;
  return from;
}

/** Turn Supabase Auth errors into clear, helpful messages. */
export function mapAuthError(message?: string | null): string {
  const raw = (message ?? '').trim();
  const m = raw.toLowerCase();
  if (!raw) return 'Something went wrong. Please try again.';
  if (m.includes('invalid login credentials')) {
    return 'Email or password is incorrect. Check your details and try again.';
  }
  if (m.includes('email not confirmed')) {
    return 'Your email address is not verified yet. Open the verification link in your inbox, or resend the email below.';
  }
  if (m.includes('user already registered') || m.includes('already been registered')) {
    return 'An account with this email already exists. Sign in instead.';
  }
  if (
    m.includes('over_email_send_rate_limit') ||
    m.includes('email rate limit') ||
    m.includes('rate limit') ||
    m.includes('too many requests')
  ) {
    return 'Too many attempts. Wait a few minutes and try again.';
  }
  if (m.includes('for security purposes')) {
    return 'Please wait a moment before trying again.';
  }
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
    return 'New sign-ups are disabled for this project. Contact the project administrator.';
  }
  if (m.includes('unable to validate email') || m.includes('invalid email')) {
    return 'Enter a valid email address.';
  }
  if (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('network request failed')) {
    return 'Could not reach Supabase. Check your internet connection and try again.';
  }
  return raw;
}
