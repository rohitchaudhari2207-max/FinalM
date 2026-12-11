-- ============================================================================
-- ROOMMATE FINDER - Admin Dashboard & Reporting Migration
-- Run this in Supabase SQL Editor on your existing Roommate Finder database.
-- ============================================================================

-- 1. Extend existing profiles table with verification & account status
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'profiles_account_status_check'
    ) THEN
        ALTER TABLE public.profiles
            ADD CONSTRAINT profiles_account_status_check
            CHECK (account_status IN ('active', 'suspended'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_verified ON public.profiles (is_verified);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles (account_status);

-- 2. Admin Users Table (Provisioned only by DB owner / service_role)
CREATE TABLE IF NOT EXISTS public.admin_users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL DEFAULT 'Administrator',
    role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Security helper function to check admin role without RLS recursion
CREATE OR REPLACE FUNCTION public.is_admin(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admin_users
        WHERE id = check_user_id
          AND is_active = TRUE
    );
$$;

-- 4. Protect privileged profile columns (is_verified, account_status) from student tampering
CREATE OR REPLACE FUNCTION public.protect_profile_admin_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Allow service_role (auth.uid() IS NULL) or verified admins to modify these fields
    IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
        IF TG_OP = 'INSERT' THEN
            NEW.is_verified := FALSE;
            NEW.account_status := 'active';
        ELSIF TG_OP = 'UPDATE' THEN
            NEW.is_verified := OLD.is_verified;
            NEW.account_status := OLD.account_status;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_admin_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_admin_fields
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_profile_admin_fields();

-- 5. User Reports & Complaints Table
CREATE TABLE IF NOT EXISTS public.user_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    reported_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 3),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Under Review', 'Resolved')),
    admin_action TEXT NOT NULL DEFAULT '',
    reviewed_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_reports_no_self_report CHECK (reporter_id <> reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_reports_status ON public.user_reports (status);
CREATE INDEX IF NOT EXISTS idx_user_reports_reported ON public.user_reports (reported_user_id);
CREATE INDEX IF NOT EXISTS idx_user_reports_created ON public.user_reports (created_at DESC);

DROP TRIGGER IF EXISTS set_user_reports_updated_at ON public.user_reports;
CREATE TRIGGER set_user_reports_updated_at
    BEFORE UPDATE ON public.user_reports
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- 6. Admin Activity Logs Table
CREATE TABLE IF NOT EXISTS public.admin_activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES public.admin_users(id) ON DELETE SET NULL,
    admin_email TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'system',
    target_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON public.admin_activity_logs (created_at DESC);

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES FOR ADMIN & REPORTING
-- ============================================================================

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

-- Admin Users: Only active admins can view; no client-side insert/update/delete allowed
DROP POLICY IF EXISTS "Admins can view admin_users" ON public.admin_users;
CREATE POLICY "Admins can view admin_users"
    ON public.admin_users
    FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

-- Profiles: Keep existing student policies, add admin update/delete privileges
DROP POLICY IF EXISTS "Admins can update any profile" ON public.profiles;
CREATE POLICY "Admins can update any profile"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete any profile" ON public.profiles;
CREATE POLICY "Admins can delete any profile"
    ON public.profiles
    FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()));

-- Preferences: Allow admins to view all preferences for Student Management details
DROP POLICY IF EXISTS "Admins can view all preferences" ON public.preferences;
CREATE POLICY "Admins can view all preferences"
    ON public.preferences
    FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

-- User Reports: Students can submit & view their own reports; admins can view & update all
DROP POLICY IF EXISTS "Students can submit reports" ON public.user_reports;
CREATE POLICY "Students can submit reports"
    ON public.user_reports
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = reporter_id AND reporter_id <> reported_user_id);

DROP POLICY IF EXISTS "Students can view own submitted reports" ON public.user_reports;
CREATE POLICY "Students can view own submitted reports"
    ON public.user_reports
    FOR SELECT
    TO authenticated
    USING (auth.uid() = reporter_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update reports" ON public.user_reports;
CREATE POLICY "Admins can update reports"
    ON public.user_reports
    FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

-- Admin Activity Logs: Strictly admin-only
DROP POLICY IF EXISTS "Admins can view activity logs" ON public.admin_activity_logs;
CREATE POLICY "Admins can view activity logs"
    ON public.admin_activity_logs
    FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can insert activity logs" ON public.admin_activity_logs;
CREATE POLICY "Admins can insert activity logs"
    ON public.admin_activity_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin(auth.uid()));

-- ============================================================================
-- HOW TO PROMOTE YOUR FIRST ADMIN USER (Run manually in Supabase SQL Editor):
-- 1. Create the user in Supabase Dashboard -> Authentication -> Users -> Add User
-- 2. Run:
--    INSERT INTO public.admin_users (id, email, full_name, role)
--    SELECT id, email, 'Super Admin', 'super_admin'
--    FROM auth.users
--    WHERE email = 'admin@rcpit.ac.in';
-- ============================================================================
