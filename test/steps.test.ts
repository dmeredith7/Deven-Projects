import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, computeStats, computeSurvival, computeYear, parseCount, parseSamples, parseSync, todayIn } from "../lib/steps.ts";

const T = "2026-12-28";
const days = (...steps: number[]) => steps.map((s, i) => ({ day: addDays(T, i - steps.length + 1), steps: s }));

test("reads the number formats an iPhone can send", () => {
  for (const s of ["8123", "8,123", "8 123", "8\u202f123", "8123.47", "8123,47", "8123 count"]) assert.equal(parseCount(s), 8123, s);
  assert.equal(parseCount("1,234,567"), 1234567);
  assert.equal(parseCount("812.345"), 812);
  assert.equal(parseCount("abc"), null);
  assert.equal(parseCount("-5"), null);
});

test("drops the earliest, partial day but keeps a lone day", () => {
  assert.deepEqual(parseSync("2026-12-27 500\n2026-12-28 8,000", T), { ok: true, days: [{ day: T, steps: 8000 }] });
  assert.deepEqual(parseSync("2026-12-28 8000", T), { ok: true, days: [{ day: T, steps: 8000 }] });
});

test("accepts lists and full ISO timestamps", () => {
  assert.deepEqual(parseSync(["2026-12-28T00:00:00-05:00 42"], T), { ok: true, days: [{ day: T, steps: 42 }] });
});

test("rejects bad input", () => {
  for (const bad of ["", null, {}, "hello", "2026-02-30 5", "2026-12-28 999999", "2027-01-05 5", "2020-01-01 5"]) {
    assert.equal(parseSync(bad, T).ok, false, String(bad));
  }
});

test("ungrouped samples would double count phone and watch, so they are refused", () => {
  const r = parseSync("2026-12-28 100\n2026-12-28 200", T);
  assert.ok(!r.ok && r.error.includes("Group By"));
});

test("an unfinished today keeps the streak alive; a missed day ends it", () => {
  assert.equal(computeStats(days(8000, 9000, 100), T).streak, 2);
  assert.equal(computeStats(days(8000, 9000, 8000), T).streak, 3);
  assert.equal(computeStats(days(9000, 7999, 100), T).streak, 0);
  assert.equal(computeStats(days(9000, 9000, 9000, 10, 9000), T).bestStreak, 3);
});

test("newcomers are only counted from their first day, and today is left out of the average", () => {
  const s = computeStats(days(10000, 6000, 1), T);
  assert.deepEqual([s.hits30, s.days30, s.average, s.today], [1, 3, 8000, 1]);
  assert.equal(computeStats([], T).average, null);
});

test("today follows the person's own time zone", () => {
  const now = new Date("2026-12-28T03:00:00Z");
  assert.equal(todayIn("America/New_York", now), "2026-12-27");
  assert.equal(todayIn("Europe/London", now), "2026-12-28");
});

const samples = (...rows: [string, string, number, string][]) => ({
  starts: rows.map((r) => `${T}T${r[0]}:00-05:00`).join("\n"), ends: rows.map((r) => `${T}T${r[1]}:00-05:00`).join("\n"),
  values: rows.map((r) => r[2]).join("\n"), sources: rows.map((r) => r[3]).join("\n"),
});
const totalOf = (...rows: [string, string, number, string][]) => {
  const r = parseSamples(samples(...rows), T);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.days[0].steps;
};

test("a walk recorded by watch and phone counts once, using the watch", () => {
  assert.equal(totalOf(["09:00", "09:30", 3300, "Dee's iPhone"], ["09:00", "09:30", 3000, "Dee's Apple\u00a0Watch"]), 3000);
});

test("phone steps count when the watch was off, in full or in part", () => {
  assert.equal(totalOf(["09:00", "09:30", 3000, "Watch"], ["12:00", "12:10", 900, "iPhone"]), 3900);
  assert.equal(totalOf(["09:00", "09:30", 3000, "Watch"], ["09:15", "09:45", 2000, "iPhone"]), 4000);
});

test("one device adds up plainly, and samples are filed under their own day", () => {
  assert.equal(totalOf(["09:00", "09:10", 500, "iPhone"], ["10:00", "10:00", 7, "iPhone"]), 507);
  const r = parseSamples({ starts: "2026-12-26 23:00:00\n2026-12-27 08:00:00\n2026-12-28 08:00:00", ends: "2026-12-26 23:05:00\n2026-12-27 08:05:00\n2026-12-28 08:05:00", values: "1\n2\n3", sources: "a\na\na" }, T);
  assert.deepEqual(r, { ok: true, days: [{ day: "2026-12-27", steps: 2 }, { day: T, steps: 3 }] });
});

test("sample lists that don't line up, or have no time, are refused", () => {
  assert.equal(parseSamples({ ...samples(["09:00", "09:10", 5, "a"]), sources: "" }, T).ok, false);
  assert.equal(parseSamples({ starts: T, ends: T, values: "5", sources: "a" }, T).ok, false);
  assert.equal(parseSamples({ starts: "", ends: "", values: "", sources: "" }, T).ok, false);
});

test("a year only counts its own days, from the first one recorded", () => {
  const all = [{ day: "2025-12-31", steps: 20000 }, { day: "2026-12-25", steps: 9000 }, { day: "2026-12-27", steps: 7000 }, { day: T, steps: 8000 }];
  const y = computeYear(all, 2026, T);
  assert.deepEqual([y.total, y.goalDays, y.days, y.average], [24000, 2, 4, 8000]);
  assert.deepEqual(y.best, { day: "2026-12-25", steps: 9000 });
  assert.deepEqual(y.months[11], { month: 12, total: 24000, average: 8000, goalDays: 2 });
  assert.deepEqual([computeYear(all, 2025, T).days, computeYear(all, 2025, T).average], [1, 20000]);
  assert.deepEqual([computeYear([], 2026, T).days, computeYear([], 2026, T).best], [0, null]);
});

test("the week runs Sunday to Saturday around today", () => {
  const week = (today: string) => computeStats(days(5, 9000), today).week;
  assert.deepEqual(week(T).map((d) => d.day), [27, 28, 29, 30, 31].map((n) => `2026-12-${n}`).concat("2027-01-01", "2027-01-02")); // a Monday
  assert.deepEqual(week(T).slice(0, 3).map((d) => d.steps), [5, 9000, null]);
  assert.equal(week("2027-01-02")[0].day, "2026-12-27"); // Saturday
  assert.equal(week("2027-01-03")[0].day, "2027-01-03"); // Sunday
});

test("last one alive: out on the first missed day, once it is certain", () => {
  const from = (today: string, ...steps: (number | null)[]) =>
    computeSurvival(steps.flatMap((s, i) => (s === null ? [] : [{ day: addDays("2027-01-01", i), steps: s }])), 2027, today);
  assert.deepEqual(from("2026-12-30"), { alive: true, lasted: 0, out: null, waiting: null });
  assert.deepEqual(from("2027-01-03", 8000, 9000, 100), { alive: true, lasted: 2, out: null, waiting: null }); // today isn't over
  assert.deepEqual(from("2027-01-03", 8000, 6000), { alive: true, lasted: 1, out: null, waiting: "2027-01-02" }); // may still sync
  assert.deepEqual(from("2027-01-03", 8000, 6000, 5), { alive: false, lasted: 1, out: { day: "2027-01-02", steps: 6000 }, waiting: null });
  assert.deepEqual(from("2027-01-03", 8000, null, 9000).out, { day: "2027-01-02", steps: null });
  assert.equal(from("2027-01-08", 8000).waiting, "2027-01-02");
  assert.deepEqual(from("2027-01-09", 8000).out, { day: "2027-01-02", steps: null }); // too old to sync now
  const all = Array.from({ length: 366 }, (_, i) => ({ day: addDays("2027-01-01", i), steps: i < 365 ? 8000 : 0 }));
  assert.deepEqual(computeSurvival(all, 2027, "2028-01-05"), { alive: true, lasted: 365, out: null, waiting: null }); // next year doesn't count
});
