import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { AutoRefresh, PhotoPicker, StepChart } from "@/components/client";
import { Shell } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getParticipant } from "@/lib/data";
import { ago, dayLabel, num } from "@/lib/format";
import { GOAL } from "@/lib/steps";

export const metadata: Metadata = { title: "Participant" };

export default async function PersonPage({ params }: { params: Promise<{ username: string }> }) {
  const me = await requireUser();
  const p = await getParticipant((await params).username);
  if (!p) notFound();
  const s = p.stats;
  const hit = (s.today ?? 0) >= GOAL;
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

  return (
    <Shell>
      <AutoRefresh />
      <div>
        <Link href="/">← Everyone</Link>
        <div className="who" style={{ marginTop: ".5rem" }}>
          <Avatar person={p} size={72} />
          <div>
            <h1>{p.name}</h1>
            <p className="muted small" style={{ margin: 0 }}>{ago(p.last_sync)}</p>
          </div>
        </div>
        {p.id === me.id && <PhotoPicker hasPhoto={p.photo !== null} />}
      </div>
      <section className="panel" aria-label="Today">
        <div className="hero num">{s.today === null ? "–" : num(s.today)}</div>
        <p>{hit ? <span className="good">✓ Goal hit today</span> : s.today === null ? "Nothing in yet today" : `${num(GOAL - s.today)} to go today`}</p>
        <div className={hit ? "meter done" : "meter"} aria-hidden><span style={{ width: `${Math.min(100, ((s.today ?? 0) / GOAL) * 100)}%` }} /></div>
      </section>
      <section className="panel" aria-label="Summary">
        <dl className="stats">
          <div><dt>Current streak</dt><dd className="num">{days(s.streak)}</dd></div>
          <div><dt>Best streak</dt><dd className="num">{days(s.bestStreak)}</dd></div>
          <div><dt>30-day average</dt><dd className="num">{s.average === null ? "–" : num(s.average)}</dd></div>
          <div><dt>Goal days</dt><dd className="num">{s.days30 ? `${s.hits30} of ${s.days30}` : "–"}</dd></div>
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
    </Shell>
  );
}
