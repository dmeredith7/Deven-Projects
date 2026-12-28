import "server-only";
import { headers } from "next/headers";
import { query } from "./db";
import { computeStats, todayIn, type Day, type Stats } from "./steps.ts";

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

export async function getParticipant(username: string): Promise<Participant | null> {
  const [m] = await query<Member>(`${MEMBER} where u.username = $1`, [username.toLowerCase()]);
  if (!m) return null;
  const rows = await query<Day>(`${DAYS} where user_id = $1`, [m.id]);
  return { ...m, stats: computeStats(rows, todayIn(m.time_zone), 30) };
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
