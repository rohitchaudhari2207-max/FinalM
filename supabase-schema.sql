-- ============================================================================
-- ROOMMATE FINDER - Supabase PostgreSQL Database Schema
-- Conceptual Database: Roommate Finder
-- ============================================================================

-- Enable UUID generation extension (usually already enabled in Supabase)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES TABLE
-- Stores student public & lifestyle profile information linked to auth.users.
-- Never store passwords in this table; Supabase Auth manages credentials.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    age INTEGER NOT NULL CHECK (age >= 16 AND age <= 100),
    gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Non-binary', 'Prefer not to say')),
    phone TEXT NOT NULL CHECK (char_length(trim(phone)) >= 7 AND char_length(trim(phone)) <= 20),
    preferred_location TEXT NOT NULL CHECK (char_length(trim(preferred_location)) >= 2),
    min_budget INTEGER NOT NULL CHECK (min_budget >= 0),
    max_budget INTEGER NOT NULL CHECK (max_budget >= min_budget),
    food_preference TEXT NOT NULL CHECK (food_preference IN ('Vegetarian', 'Non-Vegetarian', 'Vegan', 'Eggetarian', 'Flexible')),
    study_habit TEXT NOT NULL CHECK (study_habit IN ('Early Bird', 'Night Owl', 'Quiet Study', 'Group Study', 'Flexible')),
    sleeping_schedule TEXT NOT NULL CHECK (sleeping_schedule IN ('Early Sleeper (9-10 PM)', 'Moderate (11 PM-12 AM)', 'Night Owl (12 AM+)', 'Flexible')),
    smoking_preference TEXT NOT NULL CHECK (smoking_preference IN ('Non-Smoker', 'Smoker', 'Occasional', 'No Preference')),
    cleanliness TEXT NOT NULL CHECK (cleanliness IN ('Very Neat', 'Moderately Neat', 'Casual', 'Flexible')),
    about_me TEXT NOT NULL DEFAULT '' CHECK (char_length(about_me) <= 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. PREFERENCES TABLE
-- Stores each student's desired roommate criteria for compatibility matching.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    preferred_location TEXT NOT NULL CHECK (char_length(trim(preferred_location)) >= 2),
    min_budget INTEGER NOT NULL CHECK (min_budget >= 0),
    max_budget INTEGER NOT NULL CHECK (max_budget >= min_budget),
    food_preference TEXT NOT NULL CHECK (food_preference IN ('Vegetarian', 'Non-Vegetarian', 'Vegan', 'Eggetarian', 'Flexible')),
    study_habit TEXT NOT NULL CHECK (study_habit IN ('Early Bird', 'Night Owl', 'Quiet Study', 'Group Study', 'Flexible')),
    sleeping_schedule TEXT NOT NULL CHECK (sleeping_schedule IN ('Early Sleeper (9-10 PM)', 'Moderate (11 PM-12 AM)', 'Night Owl (12 AM+)', 'Flexible')),
    smoking_preference TEXT NOT NULL CHECK (smoking_preference IN ('Non-Smoker', 'Smoker', 'Occasional', 'No Preference')),
    cleanliness TEXT NOT NULL CHECK (cleanliness IN ('Very Neat', 'Moderately Neat', 'Casual', 'Flexible')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. INDEXES FOR FAST FILTERING & LOOKUPS
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_location ON public.profiles (lower(preferred_location));
CREATE INDEX IF NOT EXISTS idx_profiles_budget ON public.profiles (min_budget, max_budget);
CREATE INDEX IF NOT EXISTS idx_profiles_gender ON public.profiles (gender);
CREATE INDEX IF NOT EXISTS idx_profiles_food ON public.profiles (food_preference);
CREATE INDEX IF NOT EXISTS idx_profiles_study ON public.profiles (study_habit);
CREATE INDEX IF NOT EXISTS idx_profiles_sleeping ON public.profiles (sleeping_schedule);
CREATE INDEX IF NOT EXISTS idx_profiles_smoking ON public.profiles (smoking_preference);
CREATE INDEX IF NOT EXISTS idx_preferences_user_id ON public.preferences (user_id);

-- ============================================================================
-- 4. AUTOMATIC UPDATED_AT TIMESTAMP TRIGGER
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;
CREATE TRIGGER set_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_preferences_updated_at ON public.preferences;
CREATE TRIGGER set_preferences_updated_at
    BEFORE UPDATE ON public.preferences
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preferences ENABLE ROW LEVEL SECURITY;

-- Profiles: Public read access for roommate discovery, strict owner-only writes
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Public profiles are viewable by everyone"
    ON public.profiles
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
    ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;
CREATE POLICY "Users can delete their own profile"
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING (auth.uid() = id);

-- Preferences: Strictly private to the owning user
DROP POLICY IF EXISTS "Users can view their own preferences" ON public.preferences;
CREATE POLICY "Users can view their own preferences"
    ON public.preferences
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own preferences" ON public.preferences;
CREATE POLICY "Users can insert their own preferences"
    ON public.preferences
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own preferences" ON public.preferences;
CREATE POLICY "Users can update their own preferences"
    ON public.preferences
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own preferences" ON public.preferences;
CREATE POLICY "Users can delete their own preferences"
    ON public.preferences
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);
