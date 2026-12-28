import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, computeStats, parseCount, parseSync, todayIn } from "../lib/steps.ts";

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
