// Pure step-count logic: no database, no framework. Covered by test/steps.test.ts.

export const GOAL = 8000;
const MAX_STEPS = 200_000;

export type Day = { day: string; steps: number };

/** Today's calendar date (YYYY-MM-DD) in a given time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function isRealDate(day: string): boolean {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** Reads "8123", "8,123", "8 123", "8123.47" and "8123 count". Null if it isn't a number. */
export function parseCount(raw: string): number | null {
  let s = raw.trim().replace(/[^\d]+$/, "");
  if (/^\d{1,3}([,\s'’]\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/[,\s'’]/g, "");
  s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s));
}

export type ParseResult = { ok: true; days: Day[] } | { ok: false; error: string };

/**
 * Turns what the Shortcut sends (one "2026-12-28 8123" line per day) into daily totals.
 *
 * "In the last 7 days" counts back from this exact moment, so the earliest day usually holds
 * only part of its steps. It is dropped, otherwise it would overwrite a correct total.
 */
export function parseSync(input: unknown, today: string): ParseResult {
  const text = Array.isArray(input) ? input.join("\n") : typeof input === "string" ? input : "";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return { ok: false, error: "No steps arrived. Unlock your iPhone and check that the Shortcut is allowed to read Steps in Health." };
  }

  const totals = new Map<string, number>();
  for (const line of lines) {
    const m = /^(\d{4}-\d{2}-\d{2})\S*\s+(.+)$/.exec(line);
    const steps = m ? parseCount(m[2]) : null;
    if (!m || steps === null || !isRealDate(m[1])) {
      return { ok: false, error: `Couldn't read "${line.slice(0, 60)}". Each line should look like: ${today} 8123` };
    }
    if (totals.has(m[1])) {
      return { ok: false, error: "Got several entries for one day. In Find Health Samples, set Group By to Day." };
    }
    if (steps > MAX_STEPS) return { ok: false, error: `${steps} steps on ${m[1]} is too many to be right.` };
    // One day of slack: the phone may be a time zone ahead of the profile.
    if (m[1] > addDays(today, 1) || m[1] < addDays(today, -60)) {
      return { ok: false, error: `${m[1]} is outside the last 60 days.` };
    }
    totals.set(m[1], steps);
  }

  const days = [...totals].map(([day, steps]) => ({ day, steps })).sort((a, b) => a.day.localeCompare(b.day));
  return { ok: true, days: days.length > 1 ? days.slice(1) : days };
}

export type Stats = {
  today: number | null;
  streak: number;
  bestStreak: number;
  average: number | null;
  hits30: number;
  days30: number;
  recent: { day: string; steps: number | null }[];
};

/** `recentDays` is how many days, ending today, to return for charts. */
export function computeStats(days: Day[], today: string, recentDays = 30): Stats {
  const byDay = new Map(days.filter((d) => d.day <= today).map((d) => [d.day, d.steps]));
  const hit = (day: string) => (byDay.get(day) ?? 0) >= GOAL;

  // Today isn't over yet, so falling short today doesn't break a streak.
  let streak = 0;
  for (let d = hit(today) ? today : addDays(today, -1); hit(d); d = addDays(d, -1)) streak++;

  let bestStreak = 0;
  for (const day of byDay.keys()) {
    if (!hit(day) || hit(addDays(day, -1))) continue;
    let n = 0;
    for (let d = day; hit(d); d = addDays(d, 1)) n++;
    bestStreak = Math.max(bestStreak, n);
  }

  const window = (n: number) =>
    Array.from({ length: n }, (_, i) => addDays(today, i - n + 1)).map((day) => ({ day, steps: byDay.get(day) ?? null }));

  // Count from the first recorded day so newcomers aren't marked down for days before they joined.
  const last30 = window(30);
  const first = last30.findIndex((d) => d.steps !== null);
  const counted = first === -1 ? [] : last30.slice(first);
  const finished = counted.filter((d) => d.day !== today && d.steps !== null);

  return {
    today: byDay.get(today) ?? null,
    streak,
    bestStreak,
    average: finished.length ? Math.round(finished.reduce((s, d) => s + d.steps!, 0) / finished.length) : null,
    hits30: counted.filter((d) => hit(d.day)).length,
    days30: counted.length,
    recent: window(recentDays),
  };
}
