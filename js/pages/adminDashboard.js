import { requestPasswordReset } from '../auth.js';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient.js';
import { escapeHtml, formatBudgetRange, hideAlert, showAlert } from '../ui.js';

const PAGE_SIZE = 10;

const state = {
  supabase: null,
  session: null,
  admin: null,
  serviceRoleAvailable: false,
  students: [],
  profiles: [],
  preferences: [],
  reports: [],
  logs: [],
  pages: { students: 1, profiles: 1, reports: 1, logs: 1 },
  charts: {}
};

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDateOnly(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

async function apiRequest(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.session.access_token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function logAdminAction(action, targetType, targetId, details) {
  await state.supabase.from('admin_activity_logs').insert({
    admin_id: state.admin.id,
    admin_email: state.admin.email,
    action,
    target_type: targetType,
    target_id: String(targetId || ''),
    details
  });
}

function confirmDialog(title, message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('admin-confirm-modal');
    const titleEl = document.getElementById('admin-confirm-title');
    const msgEl = document.getElementById('admin-confirm-message');
    const okBtn = document.getElementById('admin-confirm-ok');
    const cancelBtn = document.getElementById('admin-confirm-cancel');
    const closeBtn = document.getElementById('admin-confirm-close');

    titleEl.textContent = title;
    msgEl.textContent = message;
    modal.hidden = false;

    const cleanup = (result) => {
      modal.hidden = true;
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      closeBtn.removeEventListener('click', onCancel);
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    closeBtn.addEventListener('click', onCancel);
  });
}

function openDetailModal(title, htmlContent) {
  const modal = document.getElementById('admin-detail-modal');
  document.getElementById('admin-detail-title').textContent = title;
  document.getElementById('admin-detail-body').innerHTML = htmlContent;
  modal.hidden = false;
}

function renderPagination(containerId, totalItems, currentPage, onPageChange) {
  const container = document.getElementById(containerId);
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  if (totalItems === 0) {
    container.innerHTML = '<span>Showing 0 records</span>';
    return;
  }

  const start = (safePage - 1) * PAGE_SIZE + 1;
  const end = Math.min(totalItems, safePage * PAGE_SIZE);

  container.innerHTML = `
    <span>Showing ${start}–${end} of ${totalItems}</span>
    <div style="display:flex; gap:0.45rem;">
      <button class="btn btn-secondary btn-sm" type="button" data-dir="prev" ${safePage <= 1 ? 'disabled' : ''}>Prev</button>
      <span style="padding:0.35rem 0.5rem; font-weight:700;">Page ${safePage} / ${totalPages}</span>
      <button class="btn btn-secondary btn-sm" type="button" data-dir="next" ${safePage >= totalPages ? 'disabled' : ''}>Next</button>
    </div>
  `;

  container.querySelector('[data-dir="prev"]')?.addEventListener('click', () => onPageChange(safePage - 1));
  container.querySelector('[data-dir="next"]')?.addEventListener('click', () => onPageChange(safePage + 1));
}

async function verifyAdminSession() {
  const { data } = await state.supabase.auth.getSession();
  if (!data?.session) {
    window.location.href = 'admin-login.html';
    return false;
  }
  state.session = data.session;

  const meRes = await apiRequest('/api/admin/me').catch(() => ({ ok: false, status: 503 }));
  if (meRes.ok && meRes.data?.admin) {
    state.admin = meRes.data.admin;
    state.serviceRoleAvailable = true;
    return true;
  }

  if (meRes.status === 401 || meRes.status === 403) {
    await state.supabase.auth.signOut();
    window.location.href = 'admin-login.html';
    return false;
  }

  // Fallback check via RLS-protected admin_users table if server service_role is not configured
  const { data: adminRow, error } = await state.supabase
    .from('admin_users')
    .select('id, email, full_name, role, is_active')
    .eq('id', state.session.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !adminRow) {
    await state.supabase.auth.signOut();
    window.location.href = 'admin-login.html';
    return false;
  }

  state.admin = adminRow;
  state.serviceRoleAvailable = false;
  return true;
}

async function loadAllAdminData() {
  hideAlert('admin-alert');

  const [profilesRes, prefsRes, reportsRes, logsRes] = await Promise.all([
    state.supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    state.supabase.from('preferences').select('*'),
    state.supabase.from('user_reports').select('*').order('created_at', { ascending: false }),
    state.supabase.from('admin_activity_logs').select('*').order('created_at', { ascending: false }).limit(200)
  ]);

  state.profiles = profilesRes.data || [];
  state.preferences = prefsRes.data || [];
  state.reports = reportsRes.data || [];
  state.logs = logsRes.data || [];

  if (state.serviceRoleAvailable) {
    const studentsRes = await apiRequest('/api/admin/students');
    if (studentsRes.ok) {
      state.students = studentsRes.data.students || [];
    }
  } else {
    const prefMap = new Map(state.preferences.map((pr) => [pr.user_id, pr]));
    state.students = state.profiles.map((p) => ({
      id: p.id,
      email: '(Set SUPABASE_SERVICE_ROLE_KEY on server)',
      full_name: p.full_name,
      created_at: p.created_at,
      last_sign_in_at: null,
      has_profile: true,
      is_verified: Boolean(p.is_verified),
      account_status: p.account_status || 'active',
      profile: p,
      preferences: prefMap.get(p.id) || null
    }));

    showAlert(
      'admin-alert',
      'Running with client RLS only. Add SUPABASE_SERVICE_ROLE_KEY to your Render server environment to enable full Auth user listing, account suspension, and account deletion.',
      'warning'
    );
  }

  renderOverview();
  renderStudentsTable();
  renderProfilesTable();
  renderReportsTable();
  renderLocationsTable();
  renderLogsTable();
  renderSettings();
}

function renderOverview() {
  const totalStudents = state.students.length;
  const activeStudents = state.students.filter((s) => s.account_status === 'active').length;
  const totalProfiles = state.profiles.length;
  const totalPreferences = state.preferences.length;
  const verifiedStudents = state.profiles.filter((p) => p.is_verified).length;
  const reportedUsersCount = new Set(state.reports.map((r) => r.reported_user_id)).size;

  document.getElementById('stat-total-students').textContent = String(totalStudents);
  document.getElementById('stat-active-students').textContent = String(activeStudents);
  document.getElementById('stat-total-profiles').textContent = String(totalProfiles);
  document.getElementById('stat-total-preferences').textContent = String(totalPreferences);
  document.getElementById('stat-verified-students').textContent = String(verifiedStudents);
  document.getElementById('stat-reported-users').textContent = String(reportedUsersCount);

  if (typeof window.Chart === 'undefined') return;

  // Destroy previous chart instances on refresh
  for (const key of Object.keys(state.charts)) {
    state.charts[key]?.destroy();
  }

  // 1. Registrations over time (by month)
  const regByMonth = new Map();
  for (const s of state.students) {
    if (!s.created_at) continue;
    const month = s.created_at.slice(0, 7);
    regByMonth.set(month, (regByMonth.get(month) || 0) + 1);
  }
  const regLabels = Array.from(regByMonth.keys()).sort();
  state.charts.registrations = new window.Chart(document.getElementById('chart-registrations'), {
    type: 'line',
    data: {
      labels: regLabels.length ? regLabels : ['No Data'],
      datasets: [
        {
          label: 'Registrations',
          data: regLabels.length ? regLabels.map((m) => regByMonth.get(m)) : [0],
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.14)',
          fill: true,
          tension: 0.35
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  // 2. Gender distribution (only if data exists)
  const genderCounts = new Map();
  for (const p of state.profiles) {
    if (p.gender) {
      genderCounts.set(p.gender, (genderCounts.get(p.gender) || 0) + 1);
    }
  }
  const genderCard = document.getElementById('gender-chart-card');
  if (genderCounts.size === 0) {
    genderCard.style.display = 'none';
  } else {
    genderCard.style.display = 'block';
    const gLabels = Array.from(genderCounts.keys());
    state.charts.gender = new window.Chart(document.getElementById('chart-gender'), {
      type: 'doughnut',
      data: {
        labels: gLabels,
        datasets: [
          {
            data: gLabels.map((g) => genderCounts.get(g)),
            backgroundColor: ['#2563eb', '#60a5fa', '#1e40af', '#93c5fd']
          }
        ]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }

  // 3. Profiles by location
  const locCounts = new Map();
  for (const p of state.profiles) {
    const loc = (p.preferred_location || '').trim();
    if (loc) locCounts.set(loc, (locCounts.get(loc) || 0) + 1);
  }
  const topLocs = Array.from(locCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  state.charts.locations = new window.Chart(document.getElementById('chart-locations'), {
    type: 'bar',
    data: {
      labels: topLocs.length ? topLocs.map((x) => x[0]) : ['No Data'],
      datasets: [
        {
          label: 'Profiles',
          data: topLocs.length ? topLocs.map((x) => x[1]) : [0],
          backgroundColor: '#3b82f6',
          borderRadius: 6
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });

  // 4. Monthly user activity (registrations + profile updates)
  const actByMonth = new Map();
  for (const p of state.profiles) {
    const m = (p.updated_at || p.created_at || '').slice(0, 7);
    if (m) actByMonth.set(m, (actByMonth.get(m) || 0) + 1);
  }
  for (const s of state.students) {
    const m = (s.last_sign_in_at || '').slice(0, 7);
    if (m) actByMonth.set(m, (actByMonth.get(m) || 0) + 1);
  }
  const actLabels = Array.from(actByMonth.keys()).sort();
  state.charts.activity = new window.Chart(document.getElementById('chart-activity'), {
    type: 'bar',
    data: {
      labels: actLabels.length ? actLabels : ['No Data'],
      datasets: [
        {
          label: 'Active Events',
          data: actLabels.length ? actLabels.map((m) => actByMonth.get(m)) : [0],
          backgroundColor: '#1d4ed8',
          borderRadius: 6
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderStudentsTable() {
  const search = document.getElementById('student-search').value.trim().toLowerCase();
  const gender = document.getElementById('student-gender-filter').value;
  const location = document.getElementById('student-location-filter').value.trim().toLowerCase();
  const afterDate = document.getElementById('student-date-filter').value;

  const filtered = state.students.filter((s) => {
    if (search) {
      const hay = `${s.full_name} ${s.email}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (gender && s.profile?.gender !== gender) return false;
    if (location && !(s.profile?.preferred_location || '').toLowerCase().includes(location)) return false;
    if (afterDate && s.created_at && s.created_at.slice(0, 10) < afterDate) return false;
    return true;
  });

  const page = state.pages.students;
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tbody = document.getElementById('students-table-body');

  if (slice.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">No students match the current filters.</td></tr>';
  } else {
    tbody.innerHTML = slice
      .map(
        (s) => `
        <tr>
          <td><strong>${escapeHtml(s.full_name)}</strong></td>
          <td>${escapeHtml(s.email)}</td>
          <td>${s.profile ? `${escapeHtml(s.profile.preferred_location)} &bull; ${escapeHtml(s.profile.gender)}` : '<span class="input-hint">No profile yet</span>'}</td>
          <td>${escapeHtml(formatDateOnly(s.created_at))}</td>
          <td>${s.is_verified ? '<span class="verified-pill">&#10003; Verified</span>' : '<span class="input-hint">Unverified</span>'}</td>
          <td><span class="status-pill ${s.account_status === 'suspended' ? 'status-suspended' : 'status-active'}">${escapeHtml(s.account_status)}</span></td>
          <td>
            <div class="table-actions">
              <button class="btn btn-secondary btn-sm" data-act="view-student" data-id="${escapeHtml(s.id)}">View</button>
              ${
                s.has_profile
                  ? `<button class="btn btn-secondary btn-sm" data-act="${s.is_verified ? 'unverify' : 'verify'}" data-id="${escapeHtml(s.id)}">${s.is_verified ? 'Unverify' : 'Verify'}</button>`
                  : ''
              }
              <button class="btn btn-secondary btn-sm" data-act="${s.account_status === 'suspended' ? 'reactivate' : 'suspend'}" data-id="${escapeHtml(s.id)}">
                ${s.account_status === 'suspended' ? 'Reactivate' : 'Suspend'}
              </button>
              <button class="btn btn-danger btn-sm" data-act="delete-student" data-id="${escapeHtml(s.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `
      )
      .join('');
  }

  renderPagination('students-pagination', filtered.length, page, (nextPage) => {
    state.pages.students = nextPage;
    renderStudentsTable();
  });
}

function renderProfilesTable() {
  const search = document.getElementById('profile-search').value.trim().toLowerCase();
  const loc = document.getElementById('profile-location-filter').value.trim().toLowerCase();
  const minB = document.getElementById('profile-min-budget').value;
  const maxB = document.getElementById('profile-max-budget').value;

  const filtered = state.profiles.filter((p) => {
    if (search) {
      const hay = `${p.full_name} ${p.about_me} ${p.food_preference} ${p.study_habit}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (loc && !p.preferred_location.toLowerCase().includes(loc)) return false;
    if (minB !== '' && Number(p.max_budget) < Number(minB)) return false;
    if (maxB !== '' && Number(p.min_budget) > Number(maxB)) return false;
    return true;
  });

  const page = state.pages.profiles;
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tbody = document.getElementById('profiles-table-body');

  if (slice.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:2rem; color:var(--text-muted);">No roommate profiles match the current filters.</td></tr>';
  } else {
    tbody.innerHTML = slice
      .map(
        (p) => `
        <tr>
          <td><strong>${escapeHtml(p.full_name)}</strong><div class="input-hint">${escapeHtml(p.age)} yrs &bull; ${escapeHtml(p.gender)}</div></td>
          <td>${escapeHtml(p.preferred_location)}</td>
          <td>${escapeHtml(formatBudgetRange(p.min_budget, p.max_budget))}</td>
          <td><div>${escapeHtml(p.food_preference)}</div><div class="input-hint">${escapeHtml(p.study_habit)}</div></td>
          <td><div>${escapeHtml(p.sleeping_schedule)}</div><div class="input-hint">${escapeHtml(p.smoking_preference)} &bull; ${escapeHtml(p.cleanliness)}</div></td>
          <td>
            <div class="table-actions">
              <button class="btn btn-secondary btn-sm" data-act="view-student" data-id="${escapeHtml(p.id)}">Details</button>
              <button class="btn btn-danger btn-sm" data-act="delete-profile" data-id="${escapeHtml(p.id)}">Remove</button>
            </div>
          </td>
        </tr>
      `
      )
      .join('');
  }

  renderPagination('profiles-pagination', filtered.length, page, (nextPage) => {
    state.pages.profiles = nextPage;
    renderProfilesTable();
  });
}

function renderReportsTable() {
  const statusFilter = document.getElementById('report-status-filter').value;
  const studentMap = new Map(state.students.map((s) => [s.id, s]));

  const filtered = state.reports.filter((r) => (!statusFilter ? true : r.status === statusFilter));
  const page = state.pages.reports;
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tbody = document.getElementById('reports-table-body');

  const statusBadgeClass = (st) => {
    if (st === 'Resolved') return 'status-resolved';
    if (st === 'Under Review') return 'status-review';
    return 'status-pending';
  };

  if (slice.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:2rem; color:var(--text-muted);">No reports found.</td></tr>';
  } else {
    tbody.innerHTML = slice
      .map((r) => {
        const reported = studentMap.get(r.reported_user_id);
        const reporter = studentMap.get(r.reporter_id);
        return `
          <tr>
            <td><strong>${escapeHtml(reported?.full_name || r.reported_user_id)}</strong><div class="input-hint">${escapeHtml(reported?.email || '')}</div></td>
            <td>${escapeHtml(reporter?.full_name || r.reporter_id)}</td>
            <td><strong>${escapeHtml(r.reason)}</strong><div class="input-hint">${escapeHtml(r.description)}</div></td>
            <td><span class="status-pill ${statusBadgeClass(r.status)}">${escapeHtml(r.status)}</span></td>
            <td>${escapeHtml(formatDateTime(r.created_at))}</td>
            <td>
              <div class="table-actions">
                <select class="report-status-select" data-report-id="${escapeHtml(r.id)}" style="padding:0.35rem 0.5rem; font-size:0.82rem; width:auto;">
                  <option value="Pending" ${r.status === 'Pending' ? 'selected' : ''}>Pending</option>
                  <option value="Under Review" ${r.status === 'Under Review' ? 'selected' : ''}>Under Review</option>
                  <option value="Resolved" ${r.status === 'Resolved' ? 'selected' : ''}>Resolved</option>
                </select>
                <button class="btn btn-secondary btn-sm" data-act="view-student" data-id="${escapeHtml(r.reported_user_id)}">Inspect</button>
                <button class="btn btn-danger btn-sm" data-act="suspend" data-id="${escapeHtml(r.reported_user_id)}">Suspend</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  renderPagination('reports-pagination', filtered.length, page, (nextPage) => {
    state.pages.reports = nextPage;
    renderReportsTable();
  });
}

function renderLocationsTable() {
  const map = new Map();
  for (const p of state.profiles) {
    const raw = (p.preferred_location || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (!map.has(key)) {
      map.set(key, { name: raw, total: 0, available: 0, verified: 0 });
    }
    const entry = map.get(key);
    entry.total += 1;
    if (p.account_status !== 'suspended') entry.available += 1;
    if (p.is_verified) entry.verified += 1;
  }

  const rows = Array.from(map.values()).sort((a, b) => b.total - a.total);
  const tbody = document.getElementById('locations-table-body');

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:2rem; color:var(--text-muted);">No location data available yet.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map(
      (loc) => `
      <tr>
        <td><strong>${escapeHtml(loc.name)}</strong></td>
        <td>${loc.total}</td>
        <td>${loc.available}</td>
        <td>${loc.verified}</td>
      </tr>
    `
    )
    .join('');
}

function renderLogsTable() {
  const page = state.pages.logs;
  const slice = state.logs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const tbody = document.getElementById('logs-table-body');

  if (slice.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:2rem; color:var(--text-muted);">No activity logs recorded yet.</td></tr>';
  } else {
    tbody.innerHTML = slice
      .map(
        (l) => `
        <tr>
          <td><strong>${escapeHtml(l.action)}</strong></td>
          <td>${escapeHtml(l.details)}</td>
          <td>${escapeHtml(l.admin_email)}</td>
          <td>${escapeHtml(formatDateTime(l.created_at))}</td>
        </tr>
      `
      )
      .join('');
  }

  renderPagination('logs-pagination', state.logs.length, page, (nextPage) => {
    state.pages.logs = nextPage;
    renderLogsTable();
  });
}

function renderSettings() {
  document.getElementById('admin-settings-account').innerHTML = `
    <div class="detail-item"><div class="detail-label">Administrator Name</div><div class="detail-value">${escapeHtml(state.admin.full_name)}</div></div>
    <div class="detail-item"><div class="detail-label">Email</div><div class="detail-value">${escapeHtml(state.admin.email)}</div></div>
    <div class="detail-item" style="border-bottom:none;"><div class="detail-label">Role</div><div class="detail-value">${escapeHtml(state.admin.role)}</div></div>
  `;

  document.getElementById('admin-settings-security').innerHTML = `
    <div class="detail-item"><div class="detail-label">Row Level Security (RLS)</div><div class="detail-value">Enabled on all tables</div></div>
    <div class="detail-item"><div class="detail-label">Server Admin API (service_role)</div><div class="detail-value">${state.serviceRoleAvailable ? 'Active & Verified on Server' : 'Not configured on server'}</div></div>
    <div class="detail-item" style="border-bottom:none;"><div class="detail-label">Frontend Secret Exposure</div><div class="detail-value">None (public anon key only)</div></div>
  `;
}

async function handleTableAction(action, id) {
  if (action === 'view-student') {
    const student = state.students.find((s) => s.id === id);
    const p = student?.profile || state.profiles.find((x) => x.id === id);
    const pref = student?.preferences || state.preferences.find((x) => x.user_id === id);

    openDetailModal(
      student?.full_name || p?.full_name || 'Student Details',
      `
        <div class="detail-list">
          <div class="detail-item"><div class="detail-label">Email</div><div class="detail-value">${escapeHtml(student?.email || '—')}</div></div>
          <div class="detail-item"><div class="detail-label">Phone</div><div class="detail-value">${escapeHtml(p?.phone || '—')}</div></div>
          <div class="detail-item"><div class="detail-label">Age &amp; Gender</div><div class="detail-value">${p ? `${escapeHtml(p.age)} yrs • ${escapeHtml(p.gender)}` : '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Location</div><div class="detail-value">${escapeHtml(p?.preferred_location || '—')}</div></div>
          <div class="detail-item"><div class="detail-label">Budget</div><div class="detail-value">${p ? escapeHtml(formatBudgetRange(p.min_budget, p.max_budget)) : '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Food &amp; Study</div><div class="detail-value">${p ? `${escapeHtml(p.food_preference)} • ${escapeHtml(p.study_habit)}` : '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Sleep &amp; Smoke</div><div class="detail-value">${p ? `${escapeHtml(p.sleeping_schedule)} • ${escapeHtml(p.smoking_preference)}` : '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Cleanliness</div><div class="detail-value">${escapeHtml(p?.cleanliness || '—')}</div></div>
        </div>
        ${p?.about_me ? `<p style="margin-top:0.9rem; color:var(--text-secondary);"><strong>About:</strong> ${escapeHtml(p.about_me)}</p>` : ''}
        ${
          pref
            ? `<div style="margin-top:1.1rem; padding-top:0.9rem; border-top:1px solid var(--border-light);">
                 <div class="detail-label" style="margin-bottom:0.45rem;">Desired Roommate Preferences</div>
                 <p class="input-hint">${escapeHtml(pref.preferred_location)} &bull; ${escapeHtml(formatBudgetRange(pref.min_budget, pref.max_budget))} &bull; ${escapeHtml(pref.food_preference)} &bull; ${escapeHtml(pref.study_habit)}</p>
               </div>`
            : ''
        }
      `
    );
    return;
  }

  if (action === 'verify' || action === 'unverify') {
    if (state.serviceRoleAvailable) {
      const res = await apiRequest(`/api/admin/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action })
      });
      if (!res.ok) {
        showAlert('admin-alert', res.data.error || 'Failed to update verification.', 'error');
        return;
      }
    } else {
      const { error } = await state.supabase
        .from('profiles')
        .update({ is_verified: action === 'verify' })
        .eq('id', id);
      if (error) {
        showAlert('admin-alert', error.message, 'error');
        return;
      }
      await logAdminAction(
        action === 'verify' ? 'Student Verified' : 'Student Verification Removed',
        'student',
        id,
        `${action} student ${id}`
      );
    }
    showAlert('admin-alert', `Student verification updated.`, 'success');
    await loadAllAdminData();
    return;
  }

  if (action === 'suspend' || action === 'reactivate') {
    const ok = await confirmDialog(
      action === 'suspend' ? 'Suspend Student Account?' : 'Reactivate Student Account?',
      action === 'suspend'
        ? 'This student will be blocked from signing in and hidden from roommate search.'
        : 'This student will regain access to their account and appear in roommate search.'
    );
    if (!ok) return;

    if (state.serviceRoleAvailable) {
      const res = await apiRequest(`/api/admin/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action })
      });
      if (!res.ok) {
        showAlert('admin-alert', res.data.error || 'Failed to update account status.', 'error');
        return;
      }
    } else {
      const status = action === 'suspend' ? 'suspended' : 'active';
      const { error } = await state.supabase.from('profiles').update({ account_status: status }).eq('id', id);
      if (error) {
        showAlert('admin-alert', error.message, 'error');
        return;
      }
      await logAdminAction(
        action === 'suspend' ? 'Account Suspended' : 'Account Reactivated',
        'student',
        id,
        `Set account status to ${status}`
      );
    }
    showAlert('admin-alert', `Student account ${action === 'suspend' ? 'suspended' : 'reactivated'}.`, 'success');
    await loadAllAdminData();
    return;
  }

  if (action === 'delete-student') {
    const ok = await confirmDialog(
      'Permanently Delete Student Account?',
      'This will permanently remove the student authentication account, profile, and preferences. This action cannot be undone.'
    );
    if (!ok) return;

    if (!state.serviceRoleAvailable) {
      showAlert('admin-alert', 'Deleting an Auth account requires SUPABASE_SERVICE_ROLE_KEY on the server.', 'error');
      return;
    }

    const res = await apiRequest(`/api/admin/students/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      showAlert('admin-alert', res.data.error || 'Failed to delete student account.', 'error');
      return;
    }
    showAlert('admin-alert', 'Student account permanently deleted.', 'success');
    await loadAllAdminData();
    return;
  }

  if (action === 'delete-profile') {
    const ok = await confirmDialog(
      'Remove Roommate Profile?',
      'This removes the student’s roommate profile from the search directory.'
    );
    if (!ok) return;

    if (state.serviceRoleAvailable) {
      const res = await apiRequest(`/api/admin/profiles/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        showAlert('admin-alert', res.data.error || 'Failed to delete profile.', 'error');
        return;
      }
    } else {
      const { error } = await state.supabase.from('profiles').delete().eq('id', id);
      if (error) {
        showAlert('admin-alert', error.message, 'error');
        return;
      }
      await logAdminAction('Profile Deleted', 'profile', id, `Removed roommate profile ${id}`);
    }
    showAlert('admin-alert', 'Roommate profile removed.', 'success');
    await loadAllAdminData();
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  if (!isSupabaseConfigured()) {
    document.getElementById('admin-loading').style.display = 'none';
    showAlert('admin-alert', 'Supabase is not configured.', 'error');
    return;
  }

  state.supabase = getSupabaseClient();
  const authorized = await verifyAdminSession();
  if (!authorized) return;

  document.getElementById('admin-user-label').textContent = `Signed in as ${state.admin.full_name} (${state.admin.email})`;

  // Sidebar navigation
  const sectionTitles = {
    overview: 'Dashboard Overview',
    students: 'Student Management',
    profiles: 'Roommate Profile Management',
    reports: 'Reports & Complaints',
    locations: 'Location Management',
    logs: 'Admin Activity Logs',
    settings: 'Admin Settings'
  };

  const sidebar = document.getElementById('admin-sidebar');
  document.getElementById('admin-mobile-toggle').addEventListener('click', () => {
    sidebar.classList.toggle('open');
  });

  document.querySelectorAll('.admin-nav-btn[data-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.section;
      document.querySelectorAll('.admin-nav-btn[data-section]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.admin-section').forEach((sec) => {
        sec.hidden = sec.id !== `section-${target}`;
      });
      document.getElementById('admin-section-title').textContent = sectionTitles[target] || 'Admin Dashboard';
      sidebar.classList.remove('open');
    });
  });

  // Detail modal close
  document.getElementById('admin-detail-close').addEventListener('click', () => {
    document.getElementById('admin-detail-modal').hidden = true;
  });

  // Table action delegation
  document.getElementById('admin-sections').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    handleTableAction(btn.dataset.act, btn.dataset.id);
  });

  // Report status dropdown change
  document.getElementById('reports-table-body').addEventListener('change', async (e) => {
    const sel = e.target.closest('.report-status-select');
    if (!sel) return;
    const reportId = sel.dataset.reportId;
    const newStatus = sel.value;

    const { error } = await state.supabase
      .from('user_reports')
      .update({ status: newStatus, reviewed_by: state.admin.id })
      .eq('id', reportId);

    if (error) {
      showAlert('admin-alert', `Failed to update report: ${error.message}`, 'error');
      return;
    }

    await logAdminAction(
      newStatus === 'Resolved' ? 'Report Resolved' : 'Report Status Updated',
      'report',
      reportId,
      `Marked report ${reportId} as ${newStatus}`
    );
    showAlert('admin-alert', `Report status updated to ${newStatus}.`, 'success');
    await loadAllAdminData();
  });

  // Filters
  ['student-search', 'student-gender-filter', 'student-location-filter', 'student-date-filter'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      state.pages.students = 1;
      renderStudentsTable();
    });
  });
  document.getElementById('student-filter-reset').addEventListener('click', () => {
    document.getElementById('student-search').value = '';
    document.getElementById('student-gender-filter').value = '';
    document.getElementById('student-location-filter').value = '';
    document.getElementById('student-date-filter').value = '';
    state.pages.students = 1;
    renderStudentsTable();
  });

  ['profile-search', 'profile-location-filter', 'profile-min-budget', 'profile-max-budget'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      state.pages.profiles = 1;
      renderProfilesTable();
    });
  });
  document.getElementById('profile-filter-reset').addEventListener('click', () => {
    document.getElementById('profile-search').value = '';
    document.getElementById('profile-location-filter').value = '';
    document.getElementById('profile-min-budget').value = '';
    document.getElementById('profile-max-budget').value = '';
    state.pages.profiles = 1;
    renderProfilesTable();
  });

  document.getElementById('report-status-filter').addEventListener('change', () => {
    state.pages.reports = 1;
    renderReportsTable();
  });

  document.getElementById('admin-refresh-btn').addEventListener('click', loadAllAdminData);

  document.getElementById('admin-send-reset-btn').addEventListener('click', async () => {
    const res = await requestPasswordReset(state.admin.email, 'admin-login.html');
    if (res.error) {
      showAlert('admin-alert', res.error, 'error');
    } else {
      showAlert('admin-alert', `Password reset email sent to ${state.admin.email}.`, 'success');
    }
  });

  document.getElementById('admin-logout-btn').addEventListener('click', async () => {
    await logAdminAction('Admin Logout', 'auth', state.admin.id, `Administrator ${state.admin.full_name} signed out`);
    await state.supabase.auth.signOut();
    window.location.href = 'admin-login.html';
  });

  await loadAllAdminData();
  document.getElementById('admin-loading').style.display = 'none';
  document.getElementById('admin-sections').style.display = 'block';
});
