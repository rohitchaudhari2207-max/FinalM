import { fetchMyPreferences, fetchMyProfile, requireAuth } from '../auth.js';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient.js';
import { hideAlert, initLayout, showAlert } from '../ui.js';

const SYNC_PAIRS = [
  ['preferred_location', 'pref_location'],
  ['min_budget', 'pref_min_budget'],
  ['max_budget', 'pref_max_budget'],
  ['food_preference', 'pref_food_preference'],
  ['study_habit', 'pref_study_habit'],
  ['sleeping_schedule', 'pref_sleeping_schedule'],
  ['smoking_preference', 'pref_smoking_preference'],
  ['cleanliness', 'pref_cleanliness']
];

function copyProfileToPreferences() {
  for (const [srcId, destId] of SYNC_PAIRS) {
    const src = document.getElementById(srcId);
    const dest = document.getElementById(destId);
    if (src && dest) {
      dest.value = src.value;
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await initLayout('profile');

  if (!isSupabaseConfigured()) {
    document.getElementById('profile-loading').style.display = 'none';
    showAlert(
      'profile-alert',
      'Supabase is not configured yet. Please update js/config.js with your Supabase credentials.',
      'warning'
    );
    return;
  }

  const user = await requireAuth('login.html');
  if (!user) return;

  const form = document.getElementById('profile-form');
  const submitBtn = document.getElementById('profile-submit-btn');
  const syncCheckbox = document.getElementById('sync-preferences-checkbox');
  const pageTitle = document.getElementById('profile-page-title');

  // Pre-fill existing data if available
  const [{ data: existingProfile }, { data: existingPrefs }] = await Promise.all([
    fetchMyProfile(user.id),
    fetchMyPreferences(user.id)
  ]);

  document.getElementById('profile-loading').style.display = 'none';
  form.style.display = 'block';

  if (existingProfile) {
    pageTitle.textContent = 'Edit Your Student Profile';
    submitBtn.textContent = 'Update Profile & Preferences';

    document.getElementById('full_name').value = existingProfile.full_name || '';
    document.getElementById('age').value = existingProfile.age ?? '';
    document.getElementById('gender').value = existingProfile.gender || '';
    document.getElementById('phone').value = existingProfile.phone || '';
    document.getElementById('preferred_location').value = existingProfile.preferred_location || '';
    document.getElementById('min_budget').value = existingProfile.min_budget ?? '';
    document.getElementById('max_budget').value = existingProfile.max_budget ?? '';
    document.getElementById('food_preference').value = existingProfile.food_preference || '';
    document.getElementById('study_habit').value = existingProfile.study_habit || '';
    document.getElementById('sleeping_schedule').value = existingProfile.sleeping_schedule || '';
    document.getElementById('smoking_preference').value = existingProfile.smoking_preference || '';
    document.getElementById('cleanliness').value = existingProfile.cleanliness || '';
    document.getElementById('about_me').value = existingProfile.about_me || '';
  } else {
    document.getElementById('full_name').value = user.user_metadata?.full_name || '';
  }

  if (existingPrefs) {
    document.getElementById('pref_location').value = existingPrefs.preferred_location || '';
    document.getElementById('pref_min_budget').value = existingPrefs.min_budget ?? '';
    document.getElementById('pref_max_budget').value = existingPrefs.max_budget ?? '';
    document.getElementById('pref_food_preference').value = existingPrefs.food_preference || '';
    document.getElementById('pref_study_habit').value = existingPrefs.study_habit || '';
    document.getElementById('pref_sleeping_schedule').value = existingPrefs.sleeping_schedule || '';
    document.getElementById('pref_smoking_preference').value = existingPrefs.smoking_preference || '';
    document.getElementById('pref_cleanliness').value = existingPrefs.cleanliness || '';
    syncCheckbox.checked = false;
  } else if (existingProfile) {
    copyProfileToPreferences();
  }

  // Keep preferences synced while checkbox is checked
  for (const [srcId] of SYNC_PAIRS) {
    const srcEl = document.getElementById(srcId);
    if (srcEl) {
      srcEl.addEventListener('input', () => {
        if (syncCheckbox.checked) copyProfileToPreferences();
      });
      srcEl.addEventListener('change', () => {
        if (syncCheckbox.checked) copyProfileToPreferences();
      });
    }
  }

  syncCheckbox.addEventListener('change', () => {
    if (syncCheckbox.checked) {
      copyProfileToPreferences();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideAlert('profile-alert');

    if (syncCheckbox.checked) {
      copyProfileToPreferences();
    }

    const fullName = document.getElementById('full_name').value.trim();
    const age = Number(document.getElementById('age').value);
    const gender = document.getElementById('gender').value;
    const phone = document.getElementById('phone').value.trim();
    const preferredLocation = document.getElementById('preferred_location').value.trim();
    const minBudget = Number(document.getElementById('min_budget').value);
    const maxBudget = Number(document.getElementById('max_budget').value);
    const foodPreference = document.getElementById('food_preference').value;
    const studyHabit = document.getElementById('study_habit').value;
    const sleepingSchedule = document.getElementById('sleeping_schedule').value;
    const smokingPreference = document.getElementById('smoking_preference').value;
    const cleanliness = document.getElementById('cleanliness').value;
    const aboutMe = document.getElementById('about_me').value.trim();

    const prefLocation = document.getElementById('pref_location').value.trim();
    const prefMinBudget = Number(document.getElementById('pref_min_budget').value);
    const prefMaxBudget = Number(document.getElementById('pref_max_budget').value);
    const prefFood = document.getElementById('pref_food_preference').value;
    const prefStudy = document.getElementById('pref_study_habit').value;
    const prefSleeping = document.getElementById('pref_sleeping_schedule').value;
    const prefSmoking = document.getElementById('pref_smoking_preference').value;
    const prefCleanliness = document.getElementById('pref_cleanliness').value;

    if (fullName.length < 2) {
      showAlert('profile-alert', 'Full Name must be at least 2 characters.', 'error');
      return;
    }
    if (Number.isNaN(age) || age < 16 || age > 100) {
      showAlert('profile-alert', 'Age must be between 16 and 100.', 'error');
      return;
    }
    if (!/^[+\d\s()-]{7,20}$/.test(phone)) {
      showAlert('profile-alert', 'Please enter a valid phone number (7 to 20 digits).', 'error');
      return;
    }
    if (Number.isNaN(minBudget) || Number.isNaN(maxBudget) || minBudget < 0 || maxBudget < minBudget) {
      showAlert('profile-alert', 'Maximum Budget must be greater than or equal to Minimum Budget.', 'error');
      return;
    }
    if (
      Number.isNaN(prefMinBudget) ||
      Number.isNaN(prefMaxBudget) ||
      prefMinBudget < 0 ||
      prefMaxBudget < prefMinBudget
    ) {
      showAlert(
        'profile-alert',
        'Preferred Maximum Budget must be greater than or equal to Preferred Minimum Budget.',
        'error'
      );
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';

    const supabase = getSupabaseClient();

    const profilePayload = {
      id: user.id,
      full_name: fullName,
      age,
      gender,
      phone,
      preferred_location: preferredLocation,
      min_budget: minBudget,
      max_budget: maxBudget,
      food_preference: foodPreference,
      study_habit: studyHabit,
      sleeping_schedule: sleepingSchedule,
      smoking_preference: smokingPreference,
      cleanliness,
      about_me: aboutMe
    };

    const { error: profileError } = await supabase
      .from('profiles')
      .upsert(profilePayload, { onConflict: 'id' });

    if (profileError) {
      submitBtn.disabled = false;
      submitBtn.textContent = existingProfile ? 'Update Profile & Preferences' : 'Save Profile & Preferences';
      showAlert('profile-alert', `Error saving profile: ${profileError.message}`, 'error');
      return;
    }

    const preferencesPayload = {
      user_id: user.id,
      preferred_location: prefLocation,
      min_budget: prefMinBudget,
      max_budget: prefMaxBudget,
      food_preference: prefFood,
      study_habit: prefStudy,
      sleeping_schedule: prefSleeping,
      smoking_preference: prefSmoking,
      cleanliness: prefCleanliness
    };

    const { error: prefError } = await supabase
      .from('preferences')
      .upsert(preferencesPayload, { onConflict: 'user_id' });

    submitBtn.disabled = false;
    submitBtn.textContent = 'Update Profile & Preferences';

    if (prefError) {
      showAlert('profile-alert', `Profile saved, but error saving preferences: ${prefError.message}`, 'error');
      return;
    }

    showAlert(
      'profile-alert',
      'Your student profile and roommate preferences have been saved successfully!',
      'success'
    );
  });
});
