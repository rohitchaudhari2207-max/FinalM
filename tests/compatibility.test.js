import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPATIBILITY_WEIGHTS,
  calculateCompatibility,
  calculateProfileCompletion,
  filterProfiles
} from '../js/matching.js';

const baseProfile = {
  id: 'user-1',
  full_name: 'Aarav Patel',
  age: 20,
  gender: 'Male',
  phone: '+91 9876543210',
  preferred_location: 'Koramangala, Bangalore',
  min_budget: 6000,
  max_budget: 9000,
  food_preference: 'Vegetarian',
  study_habit: 'Early Bird',
  sleeping_schedule: 'Early Sleeper (9-10 PM)',
  smoking_preference: 'Non-Smoker',
  cleanliness: 'Very Neat',
  about_me: '3rd semester CE student looking for a quiet roommate.'
};

test('calculateCompatibility returns 100% for identical profiles and sums weights to 100', () => {
  const totalWeight = Object.values(COMPATIBILITY_WEIGHTS).reduce((a, b) => a + b, 0);
  assert.equal(totalWeight, 100);

  const result = calculateCompatibility(baseProfile, { ...baseProfile, id: 'user-2' });
  assert.equal(result.score, 100);
  assert.equal(result.breakdown.length, 7);
});

test('calculateCompatibility decreases appropriately for mismatched preferences', () => {
  const opposite = {
    preferred_location: 'Baner, Pune',
    min_budget: 18000,
    max_budget: 25000,
    food_preference: 'Non-Vegetarian',
    study_habit: 'Night Owl',
    sleeping_schedule: 'Night Owl (12 AM+)',
    smoking_preference: 'Smoker',
    cleanliness: 'Casual'
  };

  const result = calculateCompatibility(baseProfile, opposite);
  assert.ok(result.score < 15, `Expected very low score for opposite profile, got ${result.score}`);
});

test('calculateCompatibility awards partial points for overlapping budget and partial location', () => {
  const partial = {
    ...baseProfile,
    preferred_location: 'Indiranagar, Bangalore',
    min_budget: 8000,
    max_budget: 12000
  };

  const result = calculateCompatibility(baseProfile, partial);
  assert.ok(result.score >= 70 && result.score < 100, `Expected 70-99, got ${result.score}`);
});

test('filterProfiles filters by location, budget, and multiple criteria', () => {
  const profiles = [
    baseProfile,
    {
      ...baseProfile,
      id: 'user-2',
      full_name: 'Priya Nair',
      gender: 'Female',
      preferred_location: 'HSR Layout, Bangalore',
      min_budget: 10000,
      max_budget: 15000,
      food_preference: 'Vegan',
      study_habit: 'Night Owl',
      smoking_preference: 'Non-Smoker'
    },
    {
      ...baseProfile,
      id: 'user-3',
      full_name: 'Kabir Mehta',
      gender: 'Male',
      preferred_location: 'Koramangala, Bangalore',
      min_budget: 5000,
      max_budget: 8000,
      food_preference: 'Vegetarian',
      study_habit: 'Early Bird',
      smoking_preference: 'Non-Smoker'
    }
  ];

  const locFiltered = filterProfiles(profiles, { location: 'koramangala' });
  assert.equal(locFiltered.length, 2);

  const budgetFiltered = filterProfiles(profiles, { minBudget: 11000, maxBudget: 14000 });
  assert.equal(budgetFiltered.length, 1);
  assert.equal(budgetFiltered[0].full_name, 'Priya Nair');

  const multiFiltered = filterProfiles(profiles, {
    location: 'Bangalore',
    gender: 'Male',
    foodPreference: 'Vegetarian',
    studyHabit: 'Early Bird',
    smokingPreference: 'Non-Smoker',
    maxBudget: 7000
  });
  assert.equal(multiFiltered.length, 2);
});

test('calculateProfileCompletion calculates 0% for null and 100% for complete profile', () => {
  const empty = calculateProfileCompletion(null);
  assert.equal(empty.percentage, 0);
  assert.equal(empty.missingFields.length, 13);

  const partial = calculateProfileCompletion({ full_name: 'Test User', age: 19 });
  assert.ok(partial.percentage > 0 && partial.percentage < 100);
  assert.equal(partial.completedCount, 2);

  const complete = calculateProfileCompletion(baseProfile);
  assert.equal(complete.percentage, 100);
  assert.equal(complete.missingFields.length, 0);
});
