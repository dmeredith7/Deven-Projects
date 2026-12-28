# 8K Club

A private step challenge for family and friends: 8,000 steps a day. Each person has a login, an Apple Shortcut sends their steps from the Health app, and everyone sees one shared dashboard.

## Put it online

1. In [Vercel](https://vercel.com), choose **Add New → Project** and import this repository. Vercel publishes the `main` branch.
2. In the project, open **Storage**, create a **Neon** Postgres database and connect it. This adds `DATABASE_URL` for you.
3. Open **Deployments** and **Redeploy**, so the app picks up the database. Tables are created on first use.
4. Open the site and sign up straight away. **The first account runs the group**; everyone after that needs the invite link.
5. On your iPhone, open **My sync** and follow the steps to build the Shortcut and share it.
6. Send people the invite link from **Group**.

## How syncing works

The Shortcut posts to `/api/sync`:

```json
{ "code": "a person's sync code", "starts": "2026-12-28T09:00:00-05:00\n...", "ends": "...", "values": "812\n...", "sources": "Dee's Apple Watch\n..." }
```

Each list has one line per Health sample. An iPhone and an Apple Watch both record the same walk, so the app counts the watch first and adds other devices only for times it didn't cover. The total should be close to the Health app's, but may not match it exactly.

Older Shortcuts send `"steps": "2026-12-28 6412"` (one line per day) instead. That still works, but it double counts for people who use both devices.

- Each sync replaces the totals for the days it sends, so missed days and late Apple Watch data fix themselves.
- The earliest day is ignored when several are sent, because "last 7 days" starts partway through it.
- Steps someone types into Health by hand count too. A Shortcut can't reliably tell them apart.

## If the person who runs the group forgets their password

Hand the role to someone else in the Neon SQL editor. They can then make a reset link on the Group page.

```sql
update users set is_owner = true where username = 'their_username';
```

## Run it locally

Needs Node 22.18+ and Postgres. Copy `.env.example` to `.env.local`, then:

```
npm install
npm run dev
npm test
```

The goal is `GOAL` in `lib/steps.ts`.
