import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.js';

export function validateEmail(email) {
  const value = String(email || '').trim();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailRegex.test(value);
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, message: 'Password must be at least 6 characters long.' };
  }
  return { valid: true, message: '' };
}

export async function getSession() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error('Error fetching session:', error.message);
    return null;
  }
  return data.session;
}

export async function getCurrentUser() {
  const session = await getSession();
  return session?.user || null;
}

/**
 * Protects private pages (Dashboard, Profile) by redirecting unauthenticated users.
 */
export async function requireAuth(redirectTo = 'login.html') {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const session = await getSession();
  if (!session || !session.user) {
    const next = encodeURIComponent(window.location.pathname.split('/').pop() || 'dashboard.html');
    window.location.href = `${redirectTo}?next=${next}`;
    return null;
  }

  const supabase = getSupabaseClient();
  const { data: prof } = await supabase
    .from('profiles')
    .select('account_status')
    .eq('id', session.user.id)
    .maybeSingle();

  if (prof?.account_status === 'suspended') {
    await supabase.auth.signOut();
    window.location.href = `${redirectTo}?suspended=1`;
    return null;
  }

  return session.user;
}

/**
 * Redirects already-authenticated users away from login/register pages.
 */
export async function redirectIfAuthenticated(target = 'dashboard.html') {
  if (!isSupabaseConfigured()) return false;
  const session = await getSession();
  if (session && session.user) {
    window.location.href = target;
    return true;
  }
  return false;
}

export async function registerUser({ fullName, email, password }) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase is not configured. Please update js/config.js with your project credentials.' };
  }

  const trimmedName = String(fullName || '').trim();
  const trimmedEmail = String(email || '').trim().toLowerCase();

  if (trimmedName.length < 2) {
    return { error: 'Please enter your full name (at least 2 characters).' };
  }
  if (!validateEmail(trimmedEmail)) {
    return { error: 'Please enter a valid email address.' };
  }
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) {
    return { error: pwCheck.message };
  }

  const { data, error } = await supabase.auth.signUp({
    email: trimmedEmail,
    password,
    options: {
      data: {
        full_name: trimmedName
      }
    }
  });

  if (error) {
    const msg = error.message || 'Registration failed.';
    if (/already registered|already exists|duplicate/i.test(msg)) {
      return { error: 'An account with this email already exists. Please log in instead.' };
    }
    return { error: msg };
  }

  // Supabase returns identities: [] when email confirmation is enabled and email already exists
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { error: 'An account with this email already exists. Please log in instead.' };
  }

  return {
    user: data.user,
    session: data.session,
    requiresEmailVerification: !data.session
  };
}

export async function loginUser({ email, password }) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase is not configured. Please update js/config.js with your project credentials.' };
  }

  const trimmedEmail = String(email || '').trim().toLowerCase();
  if (!validateEmail(trimmedEmail)) {
    return { error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { error: 'Please enter your password.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: trimmedEmail,
    password
  });

  if (error) {
    if (/invalid login credentials/i.test(error.message)) {
      return { error: 'Incorrect email or password. Please try again.' };
    }
    if (/email not confirmed/i.test(error.message)) {
      return { error: 'Please confirm your email address before logging in.' };
    }
    if (/banned|suspended/i.test(error.message)) {
      return { error: 'Your account has been suspended by an administrator.' };
    }
    return { error: error.message };
  }

  const { data: prof } = await supabase
    .from('profiles')
    .select('account_status')
    .eq('id', data.user.id)
    .maybeSingle();

  if (prof?.account_status === 'suspended') {
    await supabase.auth.signOut();
    return { error: 'Your account has been suspended by an administrator.' };
  }

  return { user: data.user, session: data.session };
}

export async function requestPasswordReset(email, redirectPath = 'admin-login.html') {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { error: 'Supabase is not configured.' };
  }
  const trimmedEmail = String(email || '').trim().toLowerCase();
  if (!validateEmail(trimmedEmail)) {
    return { error: 'Please enter a valid email address.' };
  }
  const redirectTo = `${window.location.origin}/${redirectPath}`;
  const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, { redirectTo });
  if (error) {
    return { error: error.message };
  }
  return { ok: true };
}

export async function logoutUser(redirectTo = 'login.html') {
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  window.location.href = redirectTo;
}

export async function fetchMyProfile(userId) {
  const supabase = getSupabaseClient();
  if (!supabase || !userId) return { data: null, error: null };

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  return { data, error };
}

export async function fetchMyPreferences(userId) {
  const supabase = getSupabaseClient();
  if (!supabase || !userId) return { data: null, error: null };

  const { data, error } = await supabase
    .from('preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  return { data, error };
}
