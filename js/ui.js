import { getCurrentUser, logoutUser } from './auth.js';
import { isSupabaseConfigured } from './supabaseClient.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getInitials(name) {
  const parts = String(name || 'Student').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatCurrency(amount) {
  const num = Number(amount);
  if (Number.isNaN(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN')}`;
}

export function formatBudgetRange(min, max) {
  return `${formatCurrency(min)} – ${formatCurrency(max)} / mo`;
}

export function showAlert(elementId, message, type = 'info') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = `alert alert-${type} show`;
  el.textContent = message;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export function hideAlert(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = 'alert';
  el.textContent = '';
}

export function getCompatibilityBadgeClass(score) {
  if (score >= 75) return 'compat-high';
  if (score >= 45) return 'compat-mid';
  return 'compat-low';
}

const BRAND_LOGO_SVG = `
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 10.5L12 3l9 7.5"></path>
    <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-5.5a1.5 1.5 0 0 1 3 0V21H18a1 1 0 0 0 1-1V9.5"></path>
  </svg>
`;

/**
 * Renders consistent header navigation and footer across all 8 pages,
 * adapting dynamically to the current Supabase authentication state.
 */
export async function initLayout(activePage) {
  const headerEl = document.getElementById('site-header');
  const footerEl = document.getElementById('site-footer');

  const user = await getCurrentUser();

  if (headerEl) {
    const navItems = [
      { id: 'home', label: 'Home', href: 'index.html' },
      { id: 'find', label: 'Find Roommates', href: 'find-roommates.html' },
      ...(user
        ? [
            { id: 'dashboard', label: 'Dashboard', href: 'dashboard.html' },
            { id: 'profile', label: 'Edit Profile', href: 'profile.html' }
          ]
        : []),
      { id: 'about', label: 'About Us', href: 'about.html' }
    ];

    const linksHtml = navItems
      .map(
        (item) =>
          `<li><a class="nav-link ${activePage === item.id ? 'active' : ''}" href="${item.href}">${item.label}</a></li>`
      )
      .join('');

    const actionsHtml = user
      ? `
        <span class="input-hint" style="font-weight:600; color:var(--primary-800);">
          Hi, ${escapeHtml(user.user_metadata?.full_name || user.email?.split('@')[0] || 'Student')}
        </span>
        <button id="nav-logout-btn" class="btn btn-danger btn-sm" type="button">Logout</button>
      `
      : `
        <a class="btn btn-secondary btn-sm" href="login.html">Login</a>
        <a class="btn btn-primary btn-sm" href="register.html">Register</a>
      `;

    headerEl.innerHTML = `
      <nav class="navbar" aria-label="Primary Navigation">
        <div class="container navbar-inner">
          <a class="brand-logo" href="index.html">
            <span class="brand-icon">${BRAND_LOGO_SVG}</span>
            <span>Roommate Finder</span>
          </a>
          <button id="nav-toggle-btn" class="nav-toggle" type="button" aria-label="Toggle Menu" aria-expanded="false">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
          <div id="nav-menu" class="nav-menu">
            <ul class="nav-links">${linksHtml}</ul>
            <div class="nav-actions">${actionsHtml}</div>
          </div>
        </div>
      </nav>
    `;

    const toggleBtn = document.getElementById('nav-toggle-btn');
    const navMenu = document.getElementById('nav-menu');
    if (toggleBtn && navMenu) {
      toggleBtn.addEventListener('click', () => {
        const isOpen = navMenu.classList.toggle('open');
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
      });
    }

    const logoutBtn = document.getElementById('nav-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => logoutUser('login.html'));
    }
  }

  if (footerEl) {
    footerEl.innerHTML = `
      <footer class="footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <div class="brand-logo" style="color:#fff; margin-bottom:0.8rem;">
                <span class="brand-icon">${BRAND_LOGO_SVG}</span>
                <span>Roommate Finder</span>
              </div>
              <p style="font-size:0.92rem; max-width:340px;">
                Helping college students discover compatible roommates based on budget, location, study habits, food preferences, and daily lifestyle.
              </p>
            </div>
            <div>
              <h4>Quick Links</h4>
              <ul>
                <li><a href="index.html">Home</a></li>
                <li><a href="find-roommates.html">Find Roommates</a></li>
                <li><a href="dashboard.html">Student Dashboard</a></li>
                <li><a href="about.html">About Us</a></li>
              </ul>
            </div>
            <div>
              <h4>Account</h4>
              <ul>
                <li><a href="register.html">Student Registration</a></li>
                <li><a href="login.html">Student Login</a></li>
                <li><a href="profile.html">Create / Edit Profile</a></li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>&copy; ${new Date().getFullYear()} Roommate Finder. All rights reserved.</span>
            <span>3rd Semester Computer Engineering Project &bull; Built with HTML5, CSS3, Vanilla JS &amp; Supabase</span>
          </div>
        </div>
      </footer>
    `;
  }

  // Warn gently if Supabase config placeholders are still active
  const configBanner = document.getElementById('supabase-config-warning');
  if (configBanner && !isSupabaseConfigured()) {
    configBanner.className = 'alert alert-warning show';
    configBanner.innerHTML = `
      <strong>Supabase Setup Required:</strong> Open <code>js/config.js</code> and enter your Supabase Project URL and Anon Key, then run <code>supabase-schema.sql</code> in your Supabase SQL Editor. See <code>database-setup.md</code> for step-by-step instructions.
    `;
  }

  return user;
}
