import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RingAvatar } from "@/components/avatar";
import { AutoRefresh, PhotoPicker, StepChart, YearGrid } from "@/components/client";
import { Shell, YearPicker } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getParticipant } from "@/lib/data";
import { ago, dayLabel, num } from "@/lib/format";
import { GOAL } from "@/lib/steps";

export const metadata: Metadata = { title: "Participant" };

export default async function PersonPage({ params, searchParams }: {
  params: Promise<{ username: string }>; searchParams: Promise<{ year?: string | string[] }>;
}) {
  const me = await requireUser();
  const asked = (await searchParams).year;
  const p = await getParticipant((await params).username, typeof asked === "string" ? asked : undefined);
  if (!p) notFound();
  const { stats: s, year: y, range } = p;
  const hit = (s.today ?? 0) >= GOAL;
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

  return (
    <Shell>
      <AutoRefresh />
      <section className="hero">
        <Link href="/">← Everyone</Link>
        <div className="who">
          <RingAvatar person={p} steps={s.today} size={88} />
          <div>
            <h1>{p.name}</h1>
            <p><strong className="big num">{s.today === null ? "–" : num(s.today)}</strong> {s.today !== null && "steps today"}</p>
            <p>{hit ? "✓ Goal hit" : s.today === null ? "Nothing in yet today" : `${num(GOAL - s.today)} to go`} · {ago(p.last_sync)}</p>
          </div>
        </div>
        {p.id === me.id && <PhotoPicker hasPhoto={p.photo !== null} />}
      </section>
      <section className="panel" aria-label="Summary">
        <dl className="stats">
          <div><dt>Current streak</dt><dd className="num">{days(s.streak)}</dd></div>
          <div><dt>Best streak</dt><dd className="num">{days(s.bestStreak)}</dd></div>
          <div><dt>30-day average</dt><dd className="num">{s.average === null ? "–" : num(s.average)}</dd></div>
          <div><dt>30-day goal days</dt><dd className="num">{s.days30 ? `${s.hits30} of ${s.days30}` : "–"}</dd></div>
        </dl>
      </section>
      <section className="panel">
        <h2>Last 30 days</h2>
        {s.days30 === 0 ? <p className="muted">No steps synced yet.</p> : (
          <>
            <StepChart days={s.recent} />
            <details>
              <summary>Every day as a list</summary>
              <table>
                <thead><tr><th>Day</th><th>Steps</th><th>Goal ({num(GOAL)})</th></tr></thead>
                <tbody>
                  {s.recent.slice(-s.days30).reverse().map((d) => (
                    <tr key={d.day}>
                      <td>{dayLabel(d.day)}</td>
                      <td>{d.steps === null ? "no data" : num(d.steps)}</td>
                      <td>{(d.steps ?? 0) >= GOAL ? <span className="good">✓ Hit</span> : d === s.recent.at(-1) ? "Not yet" : "Missed"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </section>
      <section className="panel" id="year">
        <h2>{range.year}</h2>
        <YearPicker range={range} path={`/p/${p.username}`} />
        {y.days === 0 ? <p className="muted">No steps in {range.year}.</p> : (
          <>
            <dl className="stats">
              <div><dt>Total steps</dt><dd className="num">{num(y.total)}</dd></div>
              <div><dt>Goal days</dt><dd className="num">{y.goalDays} of {y.days}</dd></div>
              <div><dt>Daily average</dt><dd className="num">{y.average === null ? "–" : num(y.average)}</dd></div>
              <div><dt>Best day, {dayLabel(y.best!.day, { month: "short", day: "numeric" })}</dt><dd className="num">{num(y.best!.steps)}</dd></div>
            </dl>
            <YearGrid year={range.year} days={p.yearDays} today={p.today} averages={y.months.map((m) => m.average)} />
            <details>
              <summary>Month by month</summary>
              <table>
                <thead><tr><th>Month</th><th>Steps</th><th>Average</th><th>Goal days</th></tr></thead>
                <tbody>
                  {y.months.filter((m) => m.total > 0).reverse().map((m) => (
                    <tr key={m.month}>
                      <td>{dayLabel(`${range.year}-${String(m.month).padStart(2, "0")}-01`, { month: "long" })}</td>
                      <td>{num(m.total)}</td><td>{m.average === null ? "–" : num(m.average)}</td><td>{m.goalDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </section>
    </Shell>
  );
}
