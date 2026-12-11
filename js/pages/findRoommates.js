import { fetchMyPreferences, fetchMyProfile } from '../auth.js';
import { calculateCompatibility, filterProfiles } from '../matching.js';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient.js';
import {
  escapeHtml,
  formatBudgetRange,
  getCompatibilityBadgeClass,
  getInitials,
  initLayout,
  showAlert
} from '../ui.js';

let allProfiles = [];
let userReference = null;

function readFiltersFromForm() {
  return {
    location: document.getElementById('filter-location').value.trim(),
    minBudget: document.getElementById('filter-min-budget').value,
    maxBudget: document.getElementById('filter-max-budget').value,
    gender: document.getElementById('filter-gender').value,
    foodPreference: document.getElementById('filter-food').value,
    studyHabit: document.getElementById('filter-study').value,
    sleepingSchedule: document.getElementById('filter-sleeping').value,
    smokingPreference: document.getElementById('filter-smoking').value
  };
}

function renderRoommates() {
  const filters = readFiltersFromForm();
  const filtered = filterProfiles(allProfiles, filters);

  const scored = filtered
    .map((profile) => {
      const result = userReference ? calculateCompatibility(userReference, profile) : { score: null };
      return {
        ...profile,
        compatibilityScore: result.score
      };
    })
    .sort((a, b) => (b.compatibilityScore ?? -1) - (a.compatibilityScore ?? -1));

  const countEl = document.getElementById('results-count');
  const gridEl = document.getElementById('roommates-grid');

  countEl.textContent = `Showing ${scored.length} roommate ${scored.length === 1 ? 'profile' : 'profiles'}`;

  if (scored.length === 0) {
    gridEl.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <h3>No Matching Roommates Found</h3>
        <p>Try adjusting or clearing your filters to view more student profiles.</p>
      </div>
    `;
    return;
  }

  gridEl.innerHTML = scored
    .map((r) => {
      const score = r.compatibilityScore;
      const badgeHtml =
        score !== null
          ? `<span class="compat-badge ${getCompatibilityBadgeClass(score)}">${score}% Compatible</span>`
          : `<span class="compat-badge compat-low">Login to Score</span>`;

      return `
        <article class="roommate-card">
          <div>
            <div class="roommate-card-top">
              <div class="roommate-identity">
                <div class="avatar-circle">${escapeHtml(getInitials(r.full_name))}</div>
                <div>
                  <h3 class="roommate-name">
                    ${escapeHtml(r.full_name)}
                    ${r.is_verified ? `<span class="verified-pill" title="Verified Student">&#10003; Verified</span>` : ''}
                  </h3>
                  <div class="roommate-meta">${escapeHtml(r.age)} yrs &bull; ${escapeHtml(r.preferred_location)}</div>
                </div>
              </div>
              ${badgeHtml}
            </div>

            <div class="tag-list">
              <span class="tag">${escapeHtml(r.food_preference)}</span>
              <span class="tag">${escapeHtml(r.study_habit)}</span>
              <span class="tag">${escapeHtml(r.smoking_preference)}</span>
            </div>

            <p class="roommate-bio">${escapeHtml(r.about_me || 'No description provided yet.')}</p>
          </div>

          <div class="roommate-card-footer">
            <span class="budget-text">${escapeHtml(formatBudgetRange(r.min_budget, r.max_budget))}</span>
            <a class="btn btn-primary btn-sm" href="roommate-details.html?id=${encodeURIComponent(r.id)}">View Profile</a>
          </div>
        </article>
      `;
    })
    .join('');
}

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initLayout('find');
  const loadingEl = document.getElementById('find-loading');

  if (!isSupabaseConfigured()) {
    loadingEl.style.display = 'none';
    showAlert(
      'find-alert',
      'Supabase is not configured yet. Please update js/config.js with your Project URL and Anon Key.',
      'warning'
    );
    return;
  }

  const supabase = getSupabaseClient();

  if (user) {
    const [{ data: myPrefs }, { data: myProfile }] = await Promise.all([
      fetchMyPreferences(user.id),
      fetchMyProfile(user.id)
    ]);
    userReference = myPrefs || myProfile || null;

    if (!userReference) {
      showAlert(
        'find-alert',
        'Complete your student profile to see personalized compatibility percentages on every roommate card.',
        'info'
      );
    }
  } else {
    showAlert(
      'find-alert',
      'You are browsing as a guest. Log in and complete your profile to see personalized compatibility percentages.',
      'info'
    );
  }

  let query = supabase.from('profiles').select('*').order('updated_at', { ascending: false });
  if (user) {
    query = query.neq('id', user.id);
  }

  const { data, error } = await query;
  loadingEl.style.display = 'none';

  if (error) {
    showAlert('find-alert', `Failed to retrieve profiles from Supabase: ${error.message}`, 'error');
    return;
  }

  allProfiles = (data || []).filter((p) => p.account_status !== 'suspended');
  renderRoommates();

  const filterForm = document.getElementById('filter-form');
  const clearBtn = document.getElementById('clear-filters-btn');

  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    renderRoommates();
  });

  clearBtn.addEventListener('click', () => {
    filterForm.reset();
    renderRoommates();
  });
});
