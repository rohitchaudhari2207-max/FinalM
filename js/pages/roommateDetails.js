import { fetchMyPreferences, fetchMyProfile } from '../auth.js';
import { calculateCompatibility } from '../matching.js';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient.js';
import {
  escapeHtml,
  formatBudgetRange,
  getCompatibilityBadgeClass,
  getInitials,
  initLayout,
  showAlert
} from '../ui.js';

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initLayout('find');
  const loadingEl = document.getElementById('details-loading');
  const containerEl = document.getElementById('details-container');

  if (!isSupabaseConfigured()) {
    loadingEl.style.display = 'none';
    showAlert(
      'details-alert',
      'Supabase is not configured yet. Please update js/config.js with your Supabase credentials.',
      'warning'
    );
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const profileId = params.get('id');

  if (!profileId) {
    loadingEl.style.display = 'none';
    showAlert('details-alert', 'No roommate profile ID was specified.', 'error');
    return;
  }

  const supabase = getSupabaseClient();
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', profileId)
    .maybeSingle();

  loadingEl.style.display = 'none';

  if (error || !profile) {
    showAlert(
      'details-alert',
      error ? `Unable to load profile: ${error.message}` : 'Roommate profile not found.',
      'error'
    );
    return;
  }

  let reference = null;
  if (user && user.id !== profile.id) {
    const [{ data: myPrefs }, { data: myProfile }] = await Promise.all([
      fetchMyPreferences(user.id),
      fetchMyProfile(user.id)
    ]);
    reference = myPrefs || myProfile || null;
  }

  const compatibility = reference ? calculateCompatibility(reference, profile) : null;

  containerEl.style.display = 'block';
  containerEl.innerHTML = `
    <div class="grid-2" style="align-items:start;">
      <section class="card">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:1rem; margin-bottom:1.5rem; padding-bottom:1.25rem; border-bottom:1px solid var(--border-light);">
          <div style="display:flex; align-items:center; gap:1rem;">
            <div class="avatar-circle" style="width:62px; height:62px; font-size:1.35rem;">
              ${escapeHtml(getInitials(profile.full_name))}
            </div>
            <div>
              <h2 style="font-size:1.5rem; color:var(--primary-900);">
                ${escapeHtml(profile.full_name)}
                ${profile.is_verified ? `<span class="verified-pill" style="vertical-align:middle; margin-left:0.4rem;">&#10003; Verified</span>` : ''}
              </h2>
              <p class="input-hint" style="font-size:0.95rem;">${escapeHtml(profile.age)} yrs &bull; ${escapeHtml(profile.gender)} &bull; ${escapeHtml(profile.preferred_location)}</p>
            </div>
          </div>
          ${
            compatibility
              ? `<span class="compat-badge ${getCompatibilityBadgeClass(compatibility.score)}" style="font-size:0.96rem; padding:0.45rem 1rem;">
                   ${compatibility.score}% Compatible
                 </span>`
              : ''
          }
        </div>

        <div class="detail-list">
          <div class="detail-item">
            <div class="detail-label">Preferred Location</div>
            <div class="detail-value">${escapeHtml(profile.preferred_location)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Monthly Budget</div>
            <div class="detail-value">${escapeHtml(formatBudgetRange(profile.min_budget, profile.max_budget))}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Food Preference</div>
            <div class="detail-value">${escapeHtml(profile.food_preference)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Study Habits</div>
            <div class="detail-value">${escapeHtml(profile.study_habit)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Sleeping Schedule</div>
            <div class="detail-value">${escapeHtml(profile.sleeping_schedule)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Smoking Preference</div>
            <div class="detail-value">${escapeHtml(profile.smoking_preference)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Cleanliness</div>
            <div class="detail-value">${escapeHtml(profile.cleanliness)}</div>
          </div>
          <div class="detail-item">
            <div class="detail-label">Contact Phone</div>
            <div class="detail-value">
              ${
                user
                  ? `<a href="tel:${escapeHtml(profile.phone)}">${escapeHtml(profile.phone)}</a>`
                  : `<a href="login.html">Log in to view phone number</a>`
              }
            </div>
          </div>
        </div>

        <div style="margin-top:1.35rem;">
          <div class="detail-label">About ${escapeHtml(profile.full_name)}</div>
          <p style="margin-top:0.4rem; color:var(--text-secondary);">
            ${escapeHtml(profile.about_me || 'This student has not added a bio yet.')}
          </p>
        </div>

        <div style="margin-top:1.75rem; display:flex; gap:0.75rem; flex-wrap:wrap; align-items:center;">
          <a class="btn btn-secondary" href="find-roommates.html">&larr; Back to Find Roommates</a>
          ${
            user
              ? `<a class="btn btn-primary" href="tel:${escapeHtml(profile.phone)}">Call / Contact Student</a>`
              : `<a class="btn btn-primary" href="login.html">Login to Connect</a>`
          }
          ${
            user && user.id !== profile.id
              ? `<button id="open-report-modal-btn" type="button" class="btn btn-danger btn-sm" style="margin-left:auto;">Report User</button>`
              : ''
          }
        </div>
      </section>

      <aside class="card">
        <h3 style="margin-bottom:0.4rem;">Compatibility Breakdown</h3>
        ${
          compatibility
            ? `
              <p style="margin-bottom:1.25rem;">Weighted preference score based on your saved roommate preferences.</p>
              <div style="display:grid; gap:0.95rem;">
                ${compatibility.breakdown
                  .map(
                    (item) => `
                      <div>
                        <div class="weight-row">
                          <strong>${escapeHtml(item.label)}</strong>
                          <span>${item.earned} / ${item.weight}%</span>
                        </div>
                        <div class="weight-bar">
                          <div class="weight-fill" style="width:${Math.round((item.earned / item.weight) * 100)}%;"></div>
                        </div>
                      </div>
                    `
                  )
                  .join('')}
              </div>
              <div style="margin-top:1.5rem; padding-top:1rem; border-top:1px solid var(--border-light); display:flex; justify-content:space-between; align-items:center;">
                <span style="font-weight:700; color:var(--primary-900);">Overall Compatibility</span>
                <span style="font-size:1.35rem; font-weight:800; color:var(--primary-700);">${compatibility.score}%</span>
              </div>
            `
            : `
              <p style="margin-bottom:1rem;">
                ${
                  user && user.id === profile.id
                    ? 'You are viewing your own profile.'
                    : 'Log in and complete your student profile to view a detailed compatibility breakdown across all 7 lifestyle criteria.'
                }
              </p>
              ${
                !user
                  ? `<a class="btn btn-primary btn-sm" href="login.html">Login to Calculate Compatibility</a>`
                  : user.id !== profile.id
                    ? `<a class="btn btn-primary btn-sm" href="profile.html">Complete My Profile</a>`
                    : `<a class="btn btn-secondary btn-sm" href="profile.html">Edit My Profile</a>`
              }
            `
        }
      </aside>
    </div>

    <!-- Student Report User Modal -->
    <div id="report-modal" class="modal-backdrop" hidden>
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
        <div class="modal-header">
          <h3 id="report-modal-title">Report Student Profile</h3>
          <button id="close-report-modal-btn" type="button" class="modal-close" aria-label="Close">&times;</button>
        </div>
        <div id="report-alert" class="alert" role="alert"></div>
        <form id="report-user-form">
          <div class="form-group">
            <label for="report-reason">Reason <span class="required-star">*</span></label>
            <select id="report-reason" required>
              <option value="">Select a reason</option>
              <option value="Fake or Misleading Profile">Fake or Misleading Profile</option>
              <option value="Inappropriate Content">Inappropriate Content</option>
              <option value="Harassment or Spam">Harassment or Spam</option>
              <option value="Fraudulent Activity">Fraudulent Activity</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div class="form-group">
            <label for="report-description">Description <span class="required-star">*</span></label>
            <textarea id="report-description" required maxlength="1000" placeholder="Provide details so administrators can review this report..."></textarea>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:0.75rem; margin-top:1rem;">
            <button id="cancel-report-btn" type="button" class="btn btn-secondary btn-sm">Cancel</button>
            <button id="submit-report-btn" type="submit" class="btn btn-danger btn-sm">Submit Report</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const openReportBtn = document.getElementById('open-report-modal-btn');
  const reportModal = document.getElementById('report-modal');
  const closeReportBtn = document.getElementById('close-report-modal-btn');
  const cancelReportBtn = document.getElementById('cancel-report-btn');
  const reportForm = document.getElementById('report-user-form');

  if (openReportBtn && reportModal) {
    const closeModal = () => {
      reportModal.hidden = true;
    };
    openReportBtn.addEventListener('click', () => {
      reportModal.hidden = false;
    });
    closeReportBtn?.addEventListener('click', closeModal);
    cancelReportBtn?.addEventListener('click', closeModal);
    reportModal.addEventListener('click', (e) => {
      if (e.target === reportModal) closeModal();
    });

    reportForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reason = document.getElementById('report-reason').value.trim();
      const description = document.getElementById('report-description').value.trim();
      const submitBtn = document.getElementById('submit-report-btn');

      if (!reason || description.length < 5) {
        showAlert('report-alert', 'Please select a reason and enter a brief description.', 'error');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';

      const { error: reportErr } = await supabase.from('user_reports').insert({
        reporter_id: user.id,
        reported_user_id: profile.id,
        reason,
        description
      });

      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Report';

      if (reportErr) {
        showAlert('report-alert', `Failed to submit report: ${reportErr.message}`, 'error');
        return;
      }

      showAlert('report-alert', 'Report submitted. Our administrators will review it shortly.', 'success');
      reportForm.reset();
      setTimeout(closeModal, 1200);
    });
  }
});
