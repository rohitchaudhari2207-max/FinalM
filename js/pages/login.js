import { loginUser, redirectIfAuthenticated, validateEmail } from '../auth.js';
import { hideAlert, initLayout, showAlert } from '../ui.js';

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('login');
  await redirectIfAuthenticated('dashboard.html');

  const initialParams = new URLSearchParams(window.location.search);
  if (initialParams.get('suspended') === '1') {
    showAlert('login-alert', 'Your account has been suspended by an administrator.', 'error');
  }

  const form = document.getElementById('login-form');
  const submitBtn = document.getElementById('login-submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert('login-alert');

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    if (!validateEmail(email)) {
      showAlert('login-alert', 'Please enter a valid email address.', 'error');
      return;
    }

    if (!password) {
      showAlert('login-alert', 'Please enter your password.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing In...';

    const result = await loginUser({ email, password });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In';

    if (result.error) {
      showAlert('login-alert', result.error, 'error');
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    const safeNext = next && /^[a-zA-Z0-9_-]+\.html$/.test(next) ? next : 'dashboard.html';

    showAlert('login-alert', 'Login successful! Redirecting...', 'success');
    setTimeout(() => {
      window.location.href = safeNext;
    }, 600);
  });
});
