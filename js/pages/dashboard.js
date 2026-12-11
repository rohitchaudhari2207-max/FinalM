import { fetchMyPreferences, fetchMyProfile, logoutUser, requireAuth } from '../auth.js';
import { calculateCompatibility, calculateProfileCompletion } from '../matching.js';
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
  await initLayout('dashboard');

  if (!isSupabaseConfigured()) {
    document.getElementById('dashboard-loading').style.display = 'none';
    showAlert(
      'dashboard-alert',
      'Supabase is not configured yet. Update js/config.js with your Project URL and Anon Key to enable the Student Dashboard.',
      'warning'
    );
    return;
  }

  const user = await requireAuth('login.html');
  if (!user) return;

  const logoutBtn = document.getElementById('dashboard-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => logoutUser('login.html'));
  }

  const [{ data: profile, error: profileErr }, { data: preferences }] = await Promise.all([
    fetchMyProfile(user.id),
    fetchMyPreferences(user.id)
  ]);

  if (profileErr) {
    showAlert('dashboard-alert', `Unable to load your profile: ${profileErr.message}`, 'error');
  }

  const displayName = profile?.full_name || user.user_metadata?.full_name || user.email;
  document.getElementById('welcome-heading').textContent = `Welcome back, ${displayName}!`;
  document.getElementById('student-email-subtitle').textContent = `Signed in as ${user.email}`;

  // Profile completion status
  const completion = calculateProfileCompletion(profile);
  document.getElementById('completion-percent').textContent = `${completion.percentage}%`;
  document.getElementById('completion-bar').style.width = `${completion.percentage}%`;
  document.getElementById('completion-status-text').textContent =
    completion.percentage === 100
      ? 'Profile Complete'
      : `${completion.completedCount} of ${completion.totalCount} fields completed`;

  const missingContainer = document.getElementById('missing-fields-box');
  if (completion.percentage < 100) {
    missingContainer.innerHTML = `
      <div class="alert alert-info show" style="margin-bottom:1.5rem;">
        <strong>Complete your profile to unlock accurate roommate matching.</strong>
        ${profile ? `Missing: ${escapeHtml(completion.missingFields.join(', '))}.` : 'You have not created your roommate profile yet.'}
        <a href="profile.html" style="font-weight:700; text-decoration:underline; margin-left:0.35rem;">Create / Edit Profile &rarr;</a>
      </div>
    `;
  }

  // Profile summary card
  const profileDetailsEl = document.getElementById('dashboard-profile-details');
  if (!profile) {
    profileDetailsEl.innerHTML = `
      <div class="empty-state">
        <h3>No Student Profile Found</h3>
        <p style="margin-bottom:1.1rem;">Create your profile and roommate preferences so other students can find and match with you.</p>
        <a class="btn btn-primary" href="profile.html">Create Your Profile</a>
      </div>
    `;
  } else {
    profileDetailsEl.innerHTML = `
      <div class="detail-list">
        <div class="detail-item">
          <div class="detail-label">Full Name</div>
          <div class="detail-value">${escapeHtml(profile.full_name)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Age &amp; Gender</div>
          <div class="detail-value">${escapeHtml(profile.age)} yrs &bull; ${escapeHtml(profile.gender)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Phone Number</div>
          <div class="detail-value">${escapeHtml(profile.phone)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Preferred Location</div>
          <div class="detail-value">${escapeHtml(profile.preferred_location)}</div>
        </div>
        <div class="detail-item">
          <div class="detail-label">Budget Range</div>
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
      </div>
      ${
        profile.about_me
          ? `<div style="margin-top:1.1rem;">
               <div class="detail-label">About Me</div>
               <p style="margin-top:0.25rem; color:var(--text-secondary);">${escapeHtml(profile.about_me)}</p>
             </div>`
          : ''
      }
    `;
  }

  // Fetch suggested roommates from Supabase
  const supabase = getSupabaseClient();
  const { data: candidates, error: candErr } = await supabase
    .from('profiles')
    .select('*')
    .neq('id', user.id)
    .order('updated_at', { ascending: false })
    .limit(24);

  document.getElementById('dashboard-loading').style.display = 'none';
  document.getElementById('dashboard-content').style.display = 'block';

  const suggestionsEl = document.getElementById('suggested-roommates');
  const matchCountStat = document.getElementById('available-roommates-count');

  if (candErr) {
    suggestionsEl.innerHTML = `<div class="alert alert-error show">Failed to load suggested roommates: ${escapeHtml(candErr.message)}</div>`;
    return;
  }

  const list = candidates || [];
  matchCountStat.textContent = String(list.length);

  if (list.length === 0) {
    suggestionsEl.innerHTML = `
      <div class="empty-state">
        <h3>No Other Student Profiles Yet</h3>
        <p>As soon as more students register and complete their profiles, top roommate suggestions will appear here.</p>
      </div>
    `;
    return;
  }

  const reference = preferences || profile;
  const ranked = list
    .map((cand) => ({
      ...cand,
      compatibility: reference ? calculateCompatibility(reference, cand).score : null
    }))
    .sort((a, b) => (b.compatibility ?? -1) - (a.compatibility ?? -1))
    .slice(0, 3);

  suggestionsEl.innerHTML = `
    <div class="roommate-grid">
      ${ranked
        .map((r) => {
          const score = r.compatibility;
          const badgeHtml =
            score !== null
              ? `<span class="compat-badge ${getCompatibilityBadgeClass(score)}">${score}% Match</span>`
              : `<span class="compat-badge compat-low">Complete Profile</span>`;

          return `
            <article class="roommate-card">
              <div>
                <div class="roommate-card-top">
                  <div class="roommate-identity">
                    <div class="avatar-circle">${escapeHtml(getInitials(r.full_name))}</div>
                    <div>
                      <div class="roommate-name">${escapeHtml(r.full_name)}</div>
                      <div class="roommate-meta">${escapeHtml(r.age)} yrs &bull; ${escapeHtml(r.preferred_location)}</div>
                    </div>
                  </div>
                  ${badgeHtml}
                </div>
                <div class="tag-list">
                  <span class="tag">${escapeHtml(r.food_preference)}</span>
                  <span class="tag">${escapeHtml(r.study_habit)}</span>
                </div>
                <p class="roommate-bio">${escapeHtml(r.about_me || 'Student looking for a compatible roommate.')}</p>
              </div>
              <div class="roommate-card-footer">
                <span class="budget-text">${escapeHtml(formatBudgetRange(r.min_budget, r.max_budget))}</span>
                <a class="btn btn-primary btn-sm" href="roommate-details.html?id=${encodeURIComponent(r.id)}">View Profile</a>
              </div>
            </article>
          `;
        })
        .join('')}
    </div>
  `;
});
