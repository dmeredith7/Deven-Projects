import "server-only";
import { headers } from "next/headers";
import { query } from "./db";
import { computeStats, computeSurvival, computeYear, FIRST_CHALLENGE, todayIn, type Day, type Stats, type Survival, type YearStats } from "./steps.ts";

type Member = { id: number; username: string; name: string; time_zone: string; is_owner: boolean; last_sync: Date | null; photo: string | null };
export type Participant = Member & { stats: Stats };

const DAYS = `select user_id, to_char(day, 'YYYY-MM-DD') as day, steps from steps`;
const MEMBER = `
  select u.id, u.username, u.name, u.time_zone, u.is_owner, u.last_sync,
         (extract(epoch from p.updated_at) * 1000)::bigint::text as photo
  from users u left join photos p on p.user_id = u.id`;

export async function getParticipants(): Promise<Participant[]> {
  const [members, rows] = await Promise.all([query<Member>(MEMBER), query<Day & { user_id: number }>(DAYS)]);
  return members
    .map((m) => ({ ...m, stats: computeStats(rows.filter((r) => r.user_id === m.id), todayIn(m.time_zone), 7) }))
    .sort((a, b) => (b.stats.today ?? -1) - (a.stats.today ?? -1) || a.name.localeCompare(b.name));
}

/** Reads a year from the address bar, kept between the first year with steps and this one. */
function pickYear(raw: string | undefined, days: Day[], today: string) {
  const current = Number(today.slice(0, 4));
  const first = days.reduce((y, d) => Math.min(y, Number(d.day.slice(0, 4))), current);
  const asked = /^\d{4}$/.test(raw ?? "") ? Number(raw) : current;
  return { year: Math.min(current, Math.max(first, asked)), first, current };
}
export type YearRange = ReturnType<typeof pickYear>;

export async function getLeaderboard(rawYear: string | undefined, viewerZone: string) {
  const [members, rows] = await Promise.all([query<Member>(MEMBER), query<Day & { user_id: number }>(DAYS)]);
  const range = pickYear(rawYear, rows, todayIn(viewerZone));
  const people: (Member & { year: YearStats })[] = members
    .map((m) => ({ ...m, year: computeYear(rows.filter((r) => r.user_id === m.id), range.year, todayIn(m.time_zone)) }))
    .sort((a, b) => b.year.goalDays - a.year.goalDays || b.year.total - a.year.total || a.name.localeCompare(b.name));
  return { range, people };
}

export type Challenger = Member & { year: YearStats; survival: Survival };

export async function getChallenge(rawYear: string | undefined, viewerZone: string) {
  const [members, rows] = await Promise.all([query<Member>(MEMBER), query<Day & { user_id: number }>(DAYS)]);
  const today = todayIn(viewerZone);
  const current = Math.max(FIRST_CHALLENGE, Number(today.slice(0, 4)));
  const asked = /^\d{4}$/.test(rawYear ?? "") ? Number(rawYear) : current;
  const year = Math.min(current, Math.max(FIRST_CHALLENGE, asked));
  const people: Challenger[] = members.map((m) => {
    const days = rows.filter((r) => r.user_id === m.id);
    const now = todayIn(m.time_zone);
    return { ...m, year: computeYear(days, year, now), survival: computeSurvival(days, year, now) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { today, people, range: { year, first: FIRST_CHALLENGE, current } };
}

export async function getParticipant(username: string, rawYear?: string) {
  const [m] = await query<Member>(`${MEMBER} where u.username = $1`, [username.toLowerCase()]);
  if (!m) return null;
  const rows = await query<Day>(`${DAYS} where user_id = $1`, [m.id]);
  const today = todayIn(m.time_zone);
  const range = pickYear(rawYear, rows, today);
  return {
    ...m, today, range,
    stats: computeStats(rows, today, 30),
    year: computeYear(rows, range.year, today),
    yearDays: rows.filter((d) => d.day.startsWith(`${range.year}-`) && d.day <= today),
  };
}

export async function getSetting(key: "invite_code" | "shortcut_url"): Promise<string | null> {
  const [row] = await query<{ value: string }>("select value from settings where key = $1", [key]);
  return row?.value ?? null;
}

export async function hasUsers(): Promise<boolean> {
  return (await query("select 1 from users limit 1")).length > 0;
}

export async function siteUrl(): Promise<string> {
  // Each Vercel deployment also has its own address, which goes stale and may ask for a Vercel
  // login. Links people keep must use the permanent one, whichever address this page was opened on.
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
