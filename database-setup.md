# Supabase Database Setup Guide — Roommate Finder

Follow these steps to create and configure the PostgreSQL database and authentication backend for **Roommate Finder** in Supabase.

---

## Step 1: Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and sign in (or create a free account).
2. Click **New Project**.
3. Choose your organization and enter:
   - **Name**: `Roommate Finder`
   - **Database Password**: Create a strong password and store it safely.
   - **Region**: Select the region closest to your users.
4. Click **Create new project** and wait 1–2 minutes for provisioning to finish.

---

## Step 2: Execute the SQL Schema

1. In your Supabase project dashboard, open **SQL Editor** from the left sidebar.
2. Click **New Query**.
3. Open the file `supabase-schema.sql` from the project root and copy its entire contents.
4. Paste the SQL into the Supabase SQL Editor and click **Run**.
5. Verify that it completes without errors. This creates:
   - `public.profiles` table (linked to `auth.users` via `id`)
   - `public.preferences` table (linked to `public.profiles` via `user_id`)
   - Performance indexes on location, budget, gender, food, study, sleep, and smoking columns
   - Automatic `updated_at` triggers
   - **Row Level Security (RLS)** policies so users can only insert/update/delete their own records

---

## Step 3: Configure Authentication

1. Open **Authentication** → **Providers** → **Email** in the Supabase dashboard.
2. Ensure **Email** provider is enabled.
3. **For faster college project testing (optional):**
   - Under **Email** settings, you can disable **Confirm email** during local development so newly registered students can immediately log in and create profiles without waiting for confirmation emails.
   - Keep **Confirm email** enabled in production if email verification is desired.
4. Open **Authentication** → **URL Configuration**:
   - Set **Site URL** to `http://localhost:3000` (or the port your local server uses).
   - Add `http://localhost:3000/**` to **Redirect URLs**.

---

## Step 4: Configure Frontend Credentials

1. In the Supabase dashboard, go to **Project Settings** → **API** (or **Data API** / **API Keys**).
2. Copy:
   - **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`)
   - **anon / public key** (safe for browser use when RLS is enabled)
3. Open `js/config.js` in the project folder and replace the placeholders:

```js
export const SUPABASE_CONFIG = {
  url: 'https://your-project-id.supabase.co',
  anonKey: 'your-public-anon-key'
};
```

> **Security Warning:** Never paste your `service_role` secret key into `js/config.js` or any frontend file. Only the public `anon` key should ever be used in browser code.

---

## Step 5: View & Verify Database Records

1. Open **Table Editor** in the Supabase dashboard.
2. Select `profiles` or `preferences` to inspect student rows added through the web application.
3. Open **Authentication** → **Users** to verify registered student accounts (passwords are securely hashed by Supabase Auth and are never stored in `profiles`).

---

## Step 6: Verify Row Level Security (RLS)

1. Go to **Database** → **Tables** → `profiles` → **Policies** (and repeat for `preferences`).
2. Confirm that **RLS is Enabled** on both tables.
3. Verify the active policies:
   - `profiles`: Public/authenticated `SELECT`, owner-only `INSERT / UPDATE / DELETE` (`auth.uid() = id`).
   - `preferences`: Owner-only `SELECT / INSERT / UPDATE / DELETE` (`auth.uid() = user_id`).
