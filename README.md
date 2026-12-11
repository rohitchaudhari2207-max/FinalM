# Roommate Finder

A modern, responsive full-stack web application built for a **3rd-Semester Computer Engineering** college project. Roommate Finder helps students find compatible roommates based on preferred location, monthly budget, food preferences, study habits, sleeping schedule, smoking preference, and cleanliness.

---

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES Modules)
- **Backend & Database:** Supabase PostgreSQL
- **Authentication:** Supabase Auth
- **Client SDK:** `@supabase/supabase-js` v2

No frontend frameworks (React/Angular/Vue) and no MongoDB or Firebase are used.

---

## Project Folder Structure

```text
Final/
├── index.html                  # Home landing page
├── register.html               # Student registration page
├── login.html                  # Student login page
├── dashboard.html              # Protected student dashboard
├── profile.html                # Create / Edit profile & roommate preferences
├── find-roommates.html         # Search & filter roommate profiles
├── roommate-details.html       # Detailed roommate profile & compatibility breakdown
├── about.html                  # About Us & algorithm overview
├── css/
│   └── styles.css              # Responsive blue-and-white design system
├── js/
│   ├── config.js               # Supabase Project URL & anon key configuration
│   ├── supabaseClient.js       # Singleton Supabase JS client initialization
│   ├── auth.js                 # Authentication, validation, session & route guards
│   ├── matching.js             # Deterministic compatibility algorithm, filtering & completion helpers
│   ├── ui.js                   # Shared navbar, footer, alerts & formatting helpers
│   └── pages/
│       ├── home.js             # Home page script
│       ├── register.js         # Registration form handling
│       ├── login.js            # Login form handling
│       ├── dashboard.js        # Dashboard stats, profile summary & top matches
│       ├── profile.js          # Profile & preferences create/update logic
│       ├── findRoommates.js    # Multi-filter search & compatibility ranking
│       └── roommateDetails.js  # Single profile & 7-factor score breakdown
├── tests/
│   ├── compatibility.test.js   # Unit tests for compatibility, filtering & completion logic
│   └── server.test.js          # HTTP & static asset serving tests
├── server.js                   # Zero-dependency Node.js local static server
├── package.json                # Project metadata & npm scripts
├── supabase-schema.sql         # PostgreSQL tables, constraints, indexes, triggers & RLS policies
├── database-setup.md           # Detailed Supabase setup instructions
└── README.md                   # Project documentation
```

---

## Website Pages

1. **Home Page (`index.html`)** — Brand logo, responsive navbar, hero section ("Find Your Perfect Roommate"), CTA buttons, How It Works, Core Features, and footer.
2. **Registration Page (`register.html`)** — Full Name, Email, Password, Confirm Password, email & password validation, and duplicate email handling.
3. **Login Page (`login.html`)** — Email/Password authentication, validation, and session redirect.
4. **Student Dashboard (`dashboard.html`)** — Protected route showing welcome message, profile completion percentage, profile summary, suggested roommates, and logout.
5. **Create/Edit Profile Page (`profile.html`)** — Captures all personal lifestyle fields and desired roommate preferences, persisted to Supabase `profiles` and `preferences` tables.
6. **Find Roommates Page (`find-roommates.html`)** — Live Supabase search with filters for Location, Budget, Gender, Food Preference, Study Habits, Sleeping Schedule, and Smoking Preference.
7. **Roommate Details Page (`roommate-details.html`)** — Full profile view with 7-factor Compatibility Breakdown and contact info.
8. **About Us Page (`about.html`)** — Project objectives, tech stack, and compatibility weight breakdown.

---

## Compatibility Matching Algorithm

Compatibility is calculated deterministically (no AI/ML) using the following weights:

| Factor | Weight |
| :--- | :---: |
| Location | 20% |
| Budget | 20% |
| Food Preference | 15% |
| Study Habits | 15% |
| Sleeping Schedule | 10% |
| Smoking Preference | 10% |
| Cleanliness | 10% |
| **Total** | **100%** |

---

## Getting Started (Local Setup)

### 1. Set Up Supabase
Follow the complete walkthrough in [`database-setup.md`](./database-setup.md):
1. Create a Supabase project.
2. Run [`supabase-schema.sql`](./supabase-schema.sql) in the Supabase SQL Editor.
3. Configure Email Authentication in Supabase.
4. Add your Supabase **Project URL** and **anon key** into `js/config.js`.

### 2. Run the Website Locally
Start the built-in Node.js static server:

```bash
npm start
```

Then open:
[http://localhost:3000](http://localhost:3000)

*(Alternatively, open the folder with VS Code Live Server or run `npx serve .`)*

### 3. Run Automated Tests
Run the unit and server test suite:

```bash
npm test
```

---

## Security Highlights

- **No manual password storage:** Passwords are handled exclusively by Supabase Auth.
- **Row Level Security (RLS):** Enabled on both `profiles` and `preferences`; authenticated users can only create, update, or delete their own records.
- **No secret keys in frontend:** Only the public `anon` key is placed in `js/config.js`; never expose `service_role` keys in client-side files.
- **XSS prevention:** All dynamic user data rendered into HTML is escaped via `escapeHtml()`.
