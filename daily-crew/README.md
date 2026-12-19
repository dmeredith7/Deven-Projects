# Daily crew

A phone-first daily task tracker for accountability groups. Anyone can sign up, start a group and get a 6-character code, or join a group with a code. Each person keeps a list of things to do every day; the group sees a weekly check grid, and each person's profile shows streaks, "X of Y days this month", a month calendar and how often they do each task.

It's a static site (`index.html`, `app.js`, `config.js`) that uses Firebase for sign-in and data. Hosting on GitHub Pages and the Firebase free plan cost nothing.

## Setup (about 10 minutes, once)

### 1. Create the Firebase project
1. Go to https://console.firebase.google.com and click **Create a project**. Name it something like `daily-crew`. You can turn Google Analytics off.
2. Stay on the free **Spark** plan.

### 2. Turn on sign-in
1. In the left menu: **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable **Email/Password** and **Google**.
3. Under **Settings → Authorized domains**, click **Add domain** and add `dmeredith7.github.io`.

### 3. Create the database and paste the rules
1. **Build → Firestore Database → Create database**. Pick a location near you and start in **production mode**.
2. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.

### 4. Connect the site to Firebase
1. Click the gear icon → **Project settings**. Under **Your apps**, click the web icon (`</>`), name it `Daily crew`, and register it (skip Firebase Hosting).
2. Copy the `firebaseConfig` values into `config.js`. These values identify your project and are safe to be public; `firestore.rules` is what protects the data.

### 5. Put it online with GitHub Pages
In the GitHub repo: **Settings → Pages → Build and deployment → Deploy from a branch**, choose the branch that has this folder and `/ (root)`, and save. The app will be at:

`https://dmeredith7.github.io/Deven-Projects/daily-crew/`

## Inviting people
Tap **Copy** next to your group code. It copies an invite with the link and code; the link opens the join screen with the code already filled in. People sign in with Google or email, type their name, and tap **Join**.

## Who can see what
- Only people in a group can see its members' lists and check-offs.
- Each person can change only their own list.
- Whoever starts a group can rename it and remove people.
- Anyone who has a group's code can join it, so share codes only with people you want in.

## Limits
- Up to 50 people in a group, 30 tasks a person, 20 groups a person.
- The app loads each person's last 100 days, so streaks and stats look back that far.
- The free Firebase plan allows 50,000 reads a day, which is plenty for a few small groups.
