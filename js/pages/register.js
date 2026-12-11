import { redirectIfAuthenticated, registerUser, validateEmail, validatePassword } from '../auth.js';
import { hideAlert, initLayout, showAlert } from '../ui.js';

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('register');
  await redirectIfAuthenticated('dashboard.html');

  const form = document.getElementById('register-form');
  const submitBtn = document.getElementById('register-submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert('register-alert');

    const fullName = document.getElementById('full-name').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const confirmPassword = document.getElementById('confirm-password').value;

    if (fullName.length < 2) {
      showAlert('register-alert', 'Full Name must be at least 2 characters long.', 'error');
      return;
    }

    if (!validateEmail(email)) {
      showAlert('register-alert', 'Please enter a valid email address.', 'error');
      return;
    }

    const pwResult = validatePassword(password);
    if (!pwResult.valid) {
      showAlert('register-alert', pwResult.message, 'error');
      return;
    }

    if (password !== confirmPassword) {
      showAlert('register-alert', 'Passwords do not match. Please re-enter.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating Account...';

    const result = await registerUser({ fullName, email, password });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Account';

    if (result.error) {
      showAlert('register-alert', result.error, 'error');
      return;
    }

    if (result.requiresEmailVerification) {
      showAlert(
        'register-alert',
        'Registration successful! Please check your email inbox to confirm your account, then log in.',
        'success'
      );
      form.reset();
      return;
    }

    showAlert(
      'register-alert',
      'Account created successfully! Redirecting to set up your student profile...',
      'success'
    );
    setTimeout(() => {
      window.location.href = 'profile.html';
    }, 1000);
  });
});
