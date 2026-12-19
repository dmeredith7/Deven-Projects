# Daily crew

A phone-first daily task tracker for accountability groups. Anyone can sign up, start a group and get a 6-character code, or join a group with a code. Each person keeps a list of things to do every day; the group sees a weekly check grid, and each person's profile shows streaks, "X of Y days this month", a month calendar and how often they do each task.

It's a static site (`index.html`, `app.js`, `config.js`) that uses Supabase for sign-in and data. GitHub Pages hosting and the Supabase free plan cost nothing.

## Setup (about 10 minutes, once)

### 1. Create the Supabase project
1. Go to https://supabase.com/dashboard and click **New project**. Name it something like `daily-crew`, set a database password (save it somewhere; the app doesn't need it), and pick the region closest to you.
2. Wait a minute or two for the project to finish setting up.

### 2. Create the tables and access rules
1. In the left menu, open **SQL Editor** and click **New query**.
2. Paste the whole contents of `supabase.sql` and click **Run**. You should see "Success. No rows returned". Running it again later is safe.

### 3. Set up sign-in
1. **Authentication → Sign In / Providers → Email**: make sure Email is on. Turn **Confirm email** off, so friends can sign up without waiting for an email. Supabase's free email service only sends a few emails an hour, so confirmations would stall when several people sign up at once.
2. **Authentication → URL Configuration**: set **Site URL** to `https://dmeredith7.github.io/Deven-Projects/daily-crew/` and add the same address under **Redirect URLs**.
3. Optional, Google sign-in: under **Authentication → Sign In / Providers → Google**, follow Supabase's steps to make a Google client ID, turn it on, then set `google: true` in `config.js`.

### 4. Connect the site to Supabase
1. Open **Project Settings → API** (also shown under **Connect**).
2. Copy the **Project URL** and the **anon public** key into `config.js`. Both are meant to be public; `supabase.sql` is what protects the data. Never put the `service_role` key in the site.

### 5. Put it online with GitHub Pages
In the GitHub repo: **Settings → Pages → Build and deployment → Deploy from a branch**, choose the branch that has this folder and `/ (root)`, and save. The app will be at:

`https://dmeredith7.github.io/Deven-Projects/daily-crew/`

## Inviting people
Tap **Copy** next to your group code. It copies an invite with the link and code; the link opens the join screen with the code already filled in. People sign in with email (or Google, if you turn it on), type their name, and tap **Join**.

## Who can see what
- Only people in a group can see its members' lists and check-offs.
- Each person can change only their own list.
- Whoever starts a group can rename it and remove people.
- Anyone who has a group's code can join it, so share codes only with people you want in.

## Limits
- Up to 50 people in a group, 30 tasks a person, 20 groups a person.
- Group codes can't be listed or browsed, so a group stays private unless someone shares its code.
- The app loads each person's last 100 days, so streaks and stats look back that far.
- The free Supabase plan pauses a project after a week with no visits; open the dashboard and click Restore if that happens.
