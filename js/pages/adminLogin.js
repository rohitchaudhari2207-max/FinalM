import { requestPasswordReset, validateEmail } from '../auth.js';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient.js';
import { hideAlert, showAlert } from '../ui.js';

async function verifyAdminAccess(supabase, session) {
  if (!session?.user) return null;

  // 1. Verify via backend server API when server service_role is configured
  try {
    const res = await fetch('/api/admin/me', {
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    if (res.ok) {
      const payload = await res.json();
      return payload.admin;
    }
    if (res.status === 403) {
      return null;
    }
  } catch {
    // Fallback to RLS-protected admin_users check if static-only mode
  }

  // 2. Verify via RLS-protected admin_users table
  const { data: adminRow, error } = await supabase
    .from('admin_users')
    .select('id, email, full_name, role, is_active')
    .eq('id', session.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !adminRow) return null;
  return adminRow;
}

document.addEventListener('DOMContentLoaded', async () => {
  const warningBanner = document.getElementById('supabase-config-warning');
  if (!isSupabaseConfigured()) {
    warningBanner.className = 'alert alert-warning show';
    warningBanner.innerHTML =
      '<strong>Supabase Setup Required:</strong> Configure <code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code> first.';
    return;
  }

  const supabase = getSupabaseClient();

  // Redirect if already authenticated as an active admin
  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData?.session) {
    const existingAdmin = await verifyAdminAccess(supabase, sessionData.session);
    if (existingAdmin) {
      window.location.href = 'admin.html';
      return;
    }
  }

  const loginForm = document.getElementById('admin-login-form');
  const loginBtn = document.getElementById('admin-login-btn');
  const forgotToggle = document.getElementById('forgot-password-toggle');
  const resetForm = document.getElementById('admin-reset-form');
  const resetCancelBtn = document.getElementById('reset-cancel-btn');

  forgotToggle.addEventListener('click', () => {
    resetForm.style.display = resetForm.style.display === 'none' ? 'block' : 'none';
  });

  resetCancelBtn.addEventListener('click', () => {
    resetForm.style.display = 'none';
  });

  resetForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert('admin-login-alert');
    const email = document.getElementById('reset-email').value.trim();
    const submitBtn = document.getElementById('reset-submit-btn');

    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';
    const result = await requestPasswordReset(email, 'admin-login.html');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Send Reset Link';

    if (result.error) {
      showAlert('admin-login-alert', result.error, 'error');
      return;
    }

    showAlert(
      'admin-login-alert',
      'If an administrator account exists for that email, a password reset link has been sent.',
      'success'
    );
    resetForm.style.display = 'none';
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert('admin-login-alert');

    const email = document.getElementById('admin-email').value.trim().toLowerCase();
    const password = document.getElementById('admin-password').value;

    if (!validateEmail(email)) {
      showAlert('admin-login-alert', 'Please enter a valid administrator email.', 'error');
      return;
    }
    if (!password) {
      showAlert('admin-login-alert', 'Please enter your password.', 'error');
      return;
    }

    loginBtn.disabled = true;
    loginBtn.textContent = 'Verifying Credentials...';

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data?.session) {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In to Admin Panel';
      showAlert(
        'admin-login-alert',
        error?.message || 'Invalid administrator credentials.',
        'error'
      );
      return;
    }

    const admin = await verifyAdminAccess(supabase, data.session);
    if (!admin) {
      await supabase.auth.signOut();
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In to Admin Panel';
      showAlert(
        'admin-login-alert',
        'Access denied: This account does not have administrator privileges.',
        'error'
      );
      return;
    }

    await supabase.from('admin_activity_logs').insert({
      admin_id: admin.id,
      admin_email: admin.email,
      action: 'Admin Login',
      target_type: 'auth',
      target_id: admin.id,
      details: `Administrator ${admin.full_name} signed in`
    });

    showAlert('admin-login-alert', 'Welcome! Redirecting to Admin Dashboard...', 'success');
    setTimeout(() => {
      window.location.href = 'admin.html';
    }, 500);
  });
});
