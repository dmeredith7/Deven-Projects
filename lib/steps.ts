// Pure step-count logic: no database, no framework. Covered by test/steps.test.ts.

export const GOAL = 8000;
const MAX_STEPS = 200_000;
const NO_STEPS = "No steps arrived. Unlock your iPhone and check that the Shortcut is allowed to read Steps in Health.";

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
    return { ok: false, error: NO_STEPS };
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
    totals.set(m[1], steps);
  }

  return finish(totals, today);
}

/** Checks the totals and drops the earliest, partial day. */
function finish(totals: Map<string, number>, today: string): ParseResult {
  for (const [day, steps] of totals) {
    if (steps > MAX_STEPS) return { ok: false, error: `${steps} steps on ${day} is too many to be right.` };
    // One day of slack: the phone may be a time zone ahead of the profile.
    if (day > addDays(today, 1) || day < addDays(today, -60)) return { ok: false, error: `${day} is outside the last 60 days.` };
  }
  const days = [...totals].map(([day, steps]) => ({ day, steps })).sort((a, b) => a.day.localeCompare(b.day));
  return { ok: true, days: days.length > 1 ? days.slice(1) : days };
}

export type RawSamples = { starts: unknown; ends: unknown; values: unknown; sources: unknown };
type Sample = { day: string; start: number; end: number; steps: number };

const MAX_SAMPLES = 10_000;
const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v.join("\n") : String(v ?? "")).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Reads the phone's local clock time. Any UTC offset is ignored, because days are local days. */
function parseTime(raw: string): { day: string; ms: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?/.exec(raw);
  if (!m || !isRealDate(m[1])) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}${m[3] ?? ":00"}Z`);
  return Number.isNaN(ms) ? null : { day: m[1], ms };
}

/**
 * Totals ungrouped samples the way the Health app does. An iPhone and an Apple Watch both record
 * the same walk, so a device only counts for time no higher-priority device already covered.
 * The watch comes first, then whichever device recorded the most.
 */
export function parseSamples(raw: RawSamples, today: string): ParseResult {
  const [starts, ends, values, sources] = [raw.starts, raw.ends, raw.values, raw.sources].map(list);
  if (starts.length === 0) return { ok: false, error: NO_STEPS };
  if (starts.length > MAX_SAMPLES) return { ok: false, error: "Too much data. In Find Health Samples, use the last 7 days." };
  if ([ends, values, sources].some((l) => l.length !== starts.length)) {
    return { ok: false, error: `The lists don't match: ${starts.length} starts, ${ends.length} ends, ${values.length} values, ${sources.length} sources.` };
  }

  const bySource = new Map<string, Sample[]>();
  for (let i = 0; i < starts.length; i++) {
    const start = parseTime(starts[i]);
    const end = parseTime(ends[i]);
    if (!start || !end) return { ok: false, error: `Couldn't read the time "${(start ? ends : starts)[i].slice(0, 40)}". Set the Date Format to ISO 8601 with the time included.` };
    const steps = parseCount(values[i]);
    if (steps === null) return { ok: false, error: `Couldn't read "${values[i].slice(0, 40)}" as a number of steps.` };
    const samples = bySource.get(sources[i]) ?? [];
    samples.push({ day: start.day, start: start.ms, end: Math.max(start.ms, end.ms), steps });
    bySource.set(sources[i], samples);
  }

  const total = (samples: Sample[]) => samples.reduce((n, x) => n + x.steps, 0);
  const isWatch = (name: string) => Number(/watch/i.test(name));
  const ranked = [...bySource].sort(([an, a], [bn, b]) => isWatch(bn) - isWatch(an) || total(b) - total(a));

  const totals = new Map<string, number>();
  let covered: [number, number][] = []; // sorted, never overlapping
  for (const [, samples] of ranked) {
    for (const x of samples) {
      let share: number;
      if (x.end === x.start) {
        share = covered.some(([from, to]) => from <= x.start && x.start < to) ? 0 : 1;
      } else {
        const overlap = covered.reduce((n, [from, to]) => n + Math.max(0, Math.min(to, x.end) - Math.max(from, x.start)), 0);
        share = 1 - overlap / (x.end - x.start);
      }
      totals.set(x.day, (totals.get(x.day) ?? 0) + x.steps * share);
    }
    const merged: [number, number][] = [];
    for (const [from, to] of [...covered, ...samples.map((x): [number, number] => [x.start, x.end])].sort((a, b) => a[0] - b[0])) {
      const last = merged.at(-1);
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else merged.push([from, to]);
    }
    covered = merged;
  }
  for (const [day, steps] of totals) totals.set(day, Math.round(steps));
  return finish(totals, today);
}

export type Stats = {
  today: number | null;
  streak: number;
  bestStreak: number;
  average: number | null;
  hits30: number;
  days30: number;
  recent: { day: string; steps: number | null }[];
  /** This calendar week, Sunday to Saturday, including days still to come. */
  week: { day: string; steps: number | null }[];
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
    week: Array.from({ length: 7 }, (_, i) => addDays(today, i - new Date(`${today}T00:00:00Z`).getUTCDay()))
      .map((day) => ({ day, steps: byDay.get(day) ?? null })),
  };
}

export type YearStats = {
  total: number;
  goalDays: number;
  /** Days from the first recorded day of the year up to today or December 31. */
  days: number;
  average: number | null;
  best: Day | null;
  months: { month: number; total: number; average: number | null; goalDays: number }[];
};

/** One calendar year. Today counts toward totals and goal days, but not averages, until it is over. */
export function computeYear(all: Day[], year: number, today: string): YearStats {
  const days = all.filter((d) => d.day.startsWith(`${year}-`) && d.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const sum = (list: Day[]) => list.reduce((n, d) => n + d.steps, 0);
  const average = (list: Day[]) => {
    const finished = list.filter((d) => d.day !== today);
    return finished.length ? Math.round(sum(finished) / finished.length) : null;
  };
  const goalDays = (list: Day[]) => list.filter((d) => d.steps >= GOAL).length;
  const last = `${year}-12-31` < today ? `${year}-12-31` : today;

  return {
    total: sum(days),
    goalDays: goalDays(days),
    days: days.length ? (Date.parse(last) - Date.parse(days[0].day)) / 86400_000 + 1 : 0,
    average: average(days),
    best: days.reduce<Day | null>((b, d) => (!b || d.steps > b.steps ? d : b), null),
    months: Array.from({ length: 12 }, (_, i) => {
      const list = days.filter((d) => Number(d.day.slice(5, 7)) === i + 1);
      return { month: i + 1, total: sum(list), average: average(list), goalDays: goalDays(list) };
    }),
  };
}

/** The challenge runs January 1 to December 31, starting in this year. */
export const FIRST_CHALLENGE = 2027;

export type Survival = {
  alive: boolean;
  /** Goal days in a row since January 1. */
  lasted: number;
  /** The day they missed, once it is certain. */
  out: { day: string; steps: number | null } | null;
  /** A past day that looks missed but may only be waiting for a sync. */
  waiting: string | null;
};

/**
 * "Last one alive": in until the first day under the goal.
 *
 * A short or empty day only counts as missed once it can't change any more: either a later day has
 * synced, or it is too old for a sync (which resends the past week) to reach. Otherwise someone who
 * synced at 5 pm and finished their walk at 8 would be knocked out overnight.
 */
export function computeSurvival(all: Day[], year: number, today: string): Survival {
  const byDay = new Map(all.map((d) => [d.day, d.steps]));
  const latest = all.reduce((max, d) => (d.day > max ? d.day : max), "");
  let lasted = 0;
  for (let day = `${year}-01-01`; day <= today && day <= `${year}-12-31`; day = addDays(day, 1)) {
    const steps = byDay.get(day) ?? null;
    if ((steps ?? 0) >= GOAL) lasted++;
    else if (day === today) break;
    else if (latest > day || day < addDays(today, -6)) return { alive: false, lasted, out: { day, steps }, waiting: null };
    else return { alive: true, lasted, out: null, waiting: day };
  }
  return { alive: true, lasted, out: null, waiting: null };
}
