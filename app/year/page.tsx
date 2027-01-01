import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { AutoRefresh } from "@/components/client";
import { Shell, YearPicker } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getLeaderboard } from "@/lib/data";
import { num } from "@/lib/format";
import { GOAL } from "@/lib/steps";

export const metadata: Metadata = { title: "Stats" };

export default async function YearPage({ searchParams }: { searchParams: Promise<{ year?: string | string[] }> }) {
  const me = await requireUser();
  const asked = (await searchParams).year;
  const { range, people } = await getLeaderboard(typeof asked === "string" ? asked : undefined, me.time_zone);
  const steps = people.reduce((n, p) => n + p.year.total, 0);
  const goalDays = people.reduce((n, p) => n + p.year.goalDays, 0);
  const most = Math.max(1, people[0]?.year.goalDays ?? 0);
  // People level on goal days and steps share a place.
  const place = (i: number) => people.findIndex((p) => p.year.goalDays === people[i].year.goalDays && p.year.total === people[i].year.total) + 1;

  return (
    <Shell>
      <AutoRefresh />
      <section className="hero">
        <p>{range.year} together</p>
        <h1>{num(steps)} steps</h1>
        <p>{num(goalDays)} goal {goalDays === 1 ? "day" : "days"} between all of you</p>
      </section>
      <YearPicker range={range} path="/year" />
      <section>
        <h2>Most goal days</h2>
        <p className="muted small">A goal day is {num(GOAL)} steps or more. Total steps break a tie.</p>
        <ol className="people board">
          {people.map((p, i) => (
            <li key={p.id}>
              <Link href={`/p/${p.username}?year=${range.year}#year`} className="person">
                <span className="place num">{p.year.days ? place(i) : "–"}</span>
                <Avatar person={p} size={44} />
                <div className="grow">
                  <div className="row">
                    <span className="name">{p.name}{p.id === me.id && <span className="muted"> (you)</span>}</span>
                    <span className="num">{p.year.goalDays}<small> {p.year.goalDays === 1 ? "day" : "days"}</small></span>
                  </div>
                  <div className="meter" aria-hidden><span style={{ width: `${(p.year.goalDays / most) * 100}%` }} /></div>
                  <div className="row small muted">
                    {p.year.days ? <><span>{num(p.year.total)} steps</span><span>{p.year.average === null ? "First day" : `${num(p.year.average)} a day`}</span></> : <span>No steps in {range.year}</span>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </Shell>
  );
}
