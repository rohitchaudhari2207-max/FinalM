/**
 * Deterministic Preference-Based Compatibility Matching & Profile Helpers
 *
 * Weights (Total = 100%):
 * - Location:           20%
 * - Budget:             20%
 * - Food Preference:    15%
 * - Study Habits:       15%
 * - Sleeping Schedule:  10%
 * - Smoking Preference: 10%
 * - Cleanliness:        10%
 */

export const COMPATIBILITY_WEIGHTS = {
  location: 20,
  budget: 20,
  food: 15,
  study: 15,
  sleeping: 10,
  smoking: 10,
  cleanliness: 10
};

function normalize(value) {
  return String(value || '').trim().toLowerCase();
}

export function scoreLocation(userLoc, candidateLoc) {
  const a = normalize(userLoc);
  const b = normalize(candidateLoc);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.location;
  if (a.includes(b) || b.includes(a)) return 14;

  // Partial token overlap (e.g., "Andheri West, Mumbai" vs "Andheri East, Mumbai")
  const tokensA = new Set(a.split(/[\s,/-]+/).filter(Boolean));
  const tokensB = new Set(b.split(/[\s,/-]+/).filter(Boolean));
  let shared = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) shared += 1;
  }
  if (shared > 0) return Math.min(12, shared * 6);
  return 0;
}

export function scoreBudget(userMin, userMax, candMin, candMax) {
  const uMin = Number(userMin);
  const uMax = Number(userMax);
  const cMin = Number(candMin);
  const cMax = Number(candMax);

  if ([uMin, uMax, cMin, cMax].some((n) => Number.isNaN(n) || n < 0)) {
    return 0;
  }

  const overlapStart = Math.max(uMin, cMin);
  const overlapEnd = Math.min(uMax, cMax);

  if (overlapEnd >= overlapStart) {
    const overlapSpan = overlapEnd - overlapStart;
    const minSpan = Math.max(1, Math.min(uMax - uMin, cMax - cMin));
    const ratio = Math.min(1, overlapSpan / minSpan);
    // Any overlap starts at 14/20 and scales up to 20/20
    return Math.round(14 + ratio * 6);
  }

  // No overlap: decay based on relative gap
  const gap = overlapStart - overlapEnd;
  const avgMid = Math.max(1, (uMin + uMax + cMin + cMax) / 4);
  const gapRatio = gap / avgMid;

  if (gapRatio <= 0.15) return 10;
  if (gapRatio <= 0.3) return 5;
  return 0;
}

export function scoreFood(userFood, candFood) {
  const a = normalize(userFood);
  const b = normalize(candFood);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.food;
  if (a === 'flexible' || b === 'flexible') return 12;

  const pair = new Set([a, b]);
  if (pair.has('vegetarian') && pair.has('eggetarian')) return 8;
  if (pair.has('vegetarian') && pair.has('vegan')) return 10;
  return 0;
}

export function scoreStudy(userStudy, candStudy) {
  const a = normalize(userStudy);
  const b = normalize(candStudy);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.study;
  if (a === 'flexible' || b === 'flexible') return 11;

  const pair = new Set([a, b]);
  if (pair.has('early bird') && pair.has('quiet study')) return 10;
  if (pair.has('night owl') && pair.has('quiet study')) return 9;
  if (pair.has('early bird') && pair.has('night owl')) return 2;
  return 6;
}

export function scoreSleeping(userSleep, candSleep) {
  const a = normalize(userSleep);
  const b = normalize(candSleep);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.sleeping;
  if (a === 'flexible' || b === 'flexible') return 8;

  const order = {
    'early sleeper (9-10 pm)': 0,
    'moderate (11 pm-12 am)': 1,
    'night owl (12 am+)': 2
  };
  if (a in order && b in order) {
    const diff = Math.abs(order[a] - order[b]);
    if (diff === 1) return 5;
    return 0;
  }
  return 4;
}

export function scoreSmoking(userSmoking, candSmoking) {
  const a = normalize(userSmoking);
  const b = normalize(candSmoking);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.smoking;
  if (a === 'no preference' || b === 'no preference') return 8;

  const pair = new Set([a, b]);
  if (pair.has('non-smoker') && pair.has('occasional')) return 3;
  if (pair.has('smoker') && pair.has('occasional')) return 6;
  return 0;
}

export function scoreCleanliness(userClean, candClean) {
  const a = normalize(userClean);
  const b = normalize(candClean);
  if (!a || !b) return 0;
  if (a === b) return COMPATIBILITY_WEIGHTS.cleanliness;
  if (a === 'flexible' || b === 'flexible') return 8;

  const levels = {
    'very neat': 2,
    'moderately neat': 1,
    'casual': 0
  };
  if (a in levels && b in levels) {
    const diff = Math.abs(levels[a] - levels[b]);
    return diff === 1 ? 5 : 1;
  }
  return 4;
}

/**
 * Calculates compatibility percentage (0-100) and per-criterion breakdown
 * between a reference preferences/profile object and a candidate profile.
 */
export function calculateCompatibility(reference, candidate) {
  if (!reference || !candidate) {
    return {
      score: null,
      breakdown: []
    };
  }

  const locationPts = scoreLocation(reference.preferred_location, candidate.preferred_location);
  const budgetPts = scoreBudget(
    reference.min_budget,
    reference.max_budget,
    candidate.min_budget,
    candidate.max_budget
  );
  const foodPts = scoreFood(reference.food_preference, candidate.food_preference);
  const studyPts = scoreStudy(reference.study_habit, candidate.study_habit);
  const sleepingPts = scoreSleeping(reference.sleeping_schedule, candidate.sleeping_schedule);
  const smokingPts = scoreSmoking(reference.smoking_preference, candidate.smoking_preference);
  const cleanlinessPts = scoreCleanliness(reference.cleanliness, candidate.cleanliness);

  const total = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        locationPts + budgetPts + foodPts + studyPts + sleepingPts + smokingPts + cleanlinessPts
      )
    )
  );

  return {
    score: total,
    breakdown: [
      { key: 'location', label: 'Location', earned: locationPts, weight: COMPATIBILITY_WEIGHTS.location },
      { key: 'budget', label: 'Budget', earned: budgetPts, weight: COMPATIBILITY_WEIGHTS.budget },
      { key: 'food', label: 'Food Preference', earned: foodPts, weight: COMPATIBILITY_WEIGHTS.food },
      { key: 'study', label: 'Study Habits', earned: studyPts, weight: COMPATIBILITY_WEIGHTS.study },
      { key: 'sleeping', label: 'Sleeping Schedule', earned: sleepingPts, weight: COMPATIBILITY_WEIGHTS.sleeping },
      { key: 'smoking', label: 'Smoking Preference', earned: smokingPts, weight: COMPATIBILITY_WEIGHTS.smoking },
      { key: 'cleanliness', label: 'Cleanliness', earned: cleanlinessPts, weight: COMPATIBILITY_WEIGHTS.cleanliness }
    ]
  };
}

/**
 * Filters candidate profiles based on user-supplied search criteria.
 */
export function filterProfiles(profiles, filters = {}) {
  const loc = normalize(filters.location);
  const filterMinBudget = filters.minBudget !== '' && filters.minBudget != null ? Number(filters.minBudget) : null;
  const filterMaxBudget = filters.maxBudget !== '' && filters.maxBudget != null ? Number(filters.maxBudget) : null;
  const gender = normalize(filters.gender);
  const food = normalize(filters.foodPreference);
  const study = normalize(filters.studyHabit);
  const sleeping = normalize(filters.sleepingSchedule);
  const smoking = normalize(filters.smokingPreference);

  return (profiles || []).filter((p) => {
    if (loc && !normalize(p.preferred_location).includes(loc)) return false;

    if (filterMinBudget !== null && !Number.isNaN(filterMinBudget)) {
      if (Number(p.max_budget) < filterMinBudget) return false;
    }

    if (filterMaxBudget !== null && !Number.isNaN(filterMaxBudget)) {
      if (Number(p.min_budget) > filterMaxBudget) return false;
    }

    if (gender && normalize(p.gender) !== gender) return false;
    if (food && normalize(p.food_preference) !== food) return false;
    if (study && normalize(p.study_habit) !== study) return false;
    if (sleeping && normalize(p.sleeping_schedule) !== sleeping) return false;
    if (smoking && normalize(p.smoking_preference) !== smoking) return false;

    return true;
  });
}

/**
 * Computes profile completion percentage and missing field labels.
 */
export function calculateProfileCompletion(profile) {
  const requiredFields = [
    { key: 'full_name', label: 'Full Name' },
    { key: 'age', label: 'Age' },
    { key: 'gender', label: 'Gender' },
    { key: 'phone', label: 'Phone Number' },
    { key: 'preferred_location', label: 'Preferred Location' },
    { key: 'min_budget', label: 'Minimum Budget' },
    { key: 'max_budget', label: 'Maximum Budget' },
    { key: 'food_preference', label: 'Food Preference' },
    { key: 'study_habit', label: 'Study Habits' },
    { key: 'sleeping_schedule', label: 'Sleeping Schedule' },
    { key: 'smoking_preference', label: 'Smoking Preference' },
    { key: 'cleanliness', label: 'Cleanliness Preference' },
    { key: 'about_me', label: 'About Me' }
  ];

  if (!profile) {
    return {
      percentage: 0,
      completedCount: 0,
      totalCount: requiredFields.length,
      missingFields: requiredFields.map((f) => f.label)
    };
  }

  const missingFields = [];
  let completedCount = 0;

  for (const field of requiredFields) {
    const val = profile[field.key];
    const hasValue =
      val !== null &&
      val !== undefined &&
      (typeof val === 'number' ? !Number.isNaN(val) : String(val).trim().length > 0);

    if (hasValue) {
      completedCount += 1;
    } else {
      missingFields.push(field.label);
    }
  }

  const percentage = Math.round((completedCount / requiredFields.length) * 100);
  return {
    percentage,
    completedCount,
    totalCount: requiredFields.length,
    missingFields
  };
}
