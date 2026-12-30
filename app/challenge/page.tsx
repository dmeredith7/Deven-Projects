import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { AutoRefresh } from "@/components/client";
import { Shell, YearPicker } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getChallenge, type Challenger } from "@/lib/data";
import { dayLabel, num } from "@/lib/format";
import { GOAL } from "@/lib/steps";

export const metadata: Metadata = { title: "Challenge" };

const short = (day: string) => dayLabel(day, { month: "short", day: "numeric" });
const plural = (n: number) => `${num(n)} day${n === 1 ? "" : "s"}`;

const TITLES = {
  alive: { title: "Last one alive", rule: `Hit ${num(GOAL)} every day from January 1. Miss one day and you’re out.` },
  steps: { title: "Most steps", rule: "The most total steps from January 1 to December 31." },
  consistent: { title: "Most consistent", rule: `The most days with ${num(GOAL)} steps or more. Total steps break a tie.` },
};

type Ranked = { p: Challenger; place: number };

/** Sorts people and numbers them, giving the same place to anyone the comparison calls equal. */
function rank(people: Challenger[], compare: (a: Challenger, b: Challenger) => number): Ranked[] {
  const sorted = [...people].sort(compare);
  return sorted.map((p) => ({ p, place: sorted.findIndex((q) => compare(p, q) === 0) + 1 }));
}

export default async function ChallengePage({ searchParams }: { searchParams: Promise<{ year?: string | string[] }> }) {
  const me = await requireUser();
  const asked = (await searchParams).year;
  const { today, people, range } = await getChallenge(typeof asked === "string" ? asked : undefined, me.time_zone);
  const start = `${range.year}-01-01`;
  const daysToGo = (Date.parse(start) - Date.parse(today)) / 86400_000;
  // The last days of December can still arrive for a week, because each sync resends the past week.
  const settles = `${range.year + 1}-01-08`;
  const final = today >= settles;

  const hero = (
    <section className="hero">
      <p>{range.year} challenge</p>
      <h1>Three ways to win</h1>
      <p>{daysToGo > 0 ? `Starts January 1, ${daysToGo === 1 ? "tomorrow" : `in ${daysToGo} days`}. ` : ""}Each one is worth a third of the pot.</p>
    </section>
  );

  if (daysToGo > 0) {
    return (
      <Shell>
        {hero}
        {Object.values(TITLES).map((t) => (
          <section key={t.title} className="panel prize">
            <div className="row"><h2>{t.title}</h2><span className="share">⅓ of the pot</span></div>
            <p className="muted">{t.rule}</p>
          </section>
        ))}
        <p className="muted">Everyone starts even. Leaders show up here once the first steps of {range.year} sync.</p>
      </Shell>
    );
  }

  const steps = rank(people, (a, b) => b.year.total - a.year.total);
  const consistent = rank(people, (a, b) => b.year.goalDays - a.year.goalDays || b.year.total - a.year.total);
  // Everyone still in is level; after that, whoever lasted longest.
  const alive = rank(people, (a, b) => (b.survival.out?.day ?? "9999").localeCompare(a.survival.out?.day ?? "9999"));
  const stillIn = alive.filter((r) => r.p.survival.alive);
  const decided = people.length > 1 && stillIn.length <= 1;
  const aliveTop = alive.filter((r) => r.place === 1);
  const top = (list: Ranked[]) => list.filter((r) => r.place === 1);

  return (
    <Shell>
      <AutoRefresh />
      {hero}
      <YearPicker range={range} path="/challenge" />

      <Prize {...TITLES.alive} list={alive} me={me.id}
        leader={decided || (final && stillIn.length > 0)
          ? <Leader list={aliveTop} label={aliveTop.length > 1 ? "Winners, tied" : "Winner"} value={plural(aliveTop[0].p.survival.lasted)} />
          : <Leader list={stillIn} label={`${stillIn.length} of ${people.length} still in`} />}
        value={(p) => plural(p.survival.lasted)}
        note={({ survival: s }) => s.out
          ? `Out ${short(s.out.day)}, ${s.out.steps === null ? "no steps recorded" : `${num(s.out.steps)} steps`}`
          : s.waiting ? `Still in, needs to sync ${short(s.waiting)}` : "Still in"}
        gone={(p) => !p.survival.alive} />

      <Prize {...TITLES.steps} list={steps} me={me.id}
        leader={<Leader list={steps[0].p.year.total ? top(steps) : []} label={final ? "Winner" : "Leading"} value={num(steps[0].p.year.total)} />}
        value={(p) => num(p.year.total)}
        note={(p) => p.year.average === null ? "" : `${num(p.year.average)} a day`} />

      <Prize {...TITLES.consistent} list={consistent} me={me.id}
        leader={<Leader list={consistent[0].p.year.goalDays ? top(consistent) : []} label={final ? "Winner" : "Leading"} value={plural(consistent[0].p.year.goalDays)} />}
        value={(p) => plural(p.year.goalDays)}
        note={(p) => `${num(p.year.total)} steps`} />

      <p className="muted small">
        Results are final on January 8, {range.year + 1}, so late syncs can come in. A missed day counts once a later day has synced, or after a week without a sync.
      </p>
    </Shell>
  );
}

/** One name in full; a crowd as a row of faces. */
function Leader({ list, label, value }: { list: Ranked[]; label: string; value?: string }) {
  if (list.length === 0) return <p className="muted">No one yet</p>;
  const names = list.length <= 2 ? list.map((r) => r.p.name).join(" and ") : value ? `${list.length} people` : null;
  return (
    <div className="leader">
      <span className="faces">{list.slice(0, 5).map((r) => <Avatar key={r.p.id} person={r.p} size={44} />)}</span>
      <div>
        <div className={names ? "small muted" : "name"}>{label}</div>
        {names && <div className="name">{names}</div>}
      </div>
      {value && <span className="num">{value}</span>}
    </div>
  );
}

function Prize({ title, rule, leader, list, me, value, note, gone }: {
  title: string; rule: string; leader: ReactNode; list: Ranked[]; me: number;
  value: (p: Challenger) => string; note: (p: Challenger) => string; gone?: (p: Challenger) => boolean;
}) {
  return (
    <details className="panel prize">
      <summary>
        <div className="row"><h2>{title}</h2><span className="share">⅓ of the pot</span></div>
        <p className="muted small">{rule}</p>
        {leader}
        <span className="toggle"><span className="show">See how everyone ranks</span><span className="hide">Hide the ranking</span></span>
      </summary>
      <ol className="ranks">
        {list.map(({ p, place }) => (
          <li key={p.id} className={gone?.(p) ? "gone" : undefined}>
            <Link href={`/p/${p.username}`}>
              <span className="place num">{place}</span>
              <Avatar person={p} size={36} />
              <div>
                <div className="name">{p.name}{p.id === me && <span className="muted"> (you)</span>}</div>
                <div className="muted small">{note(p)}</div>
              </div>
              <span className="num">{value(p)}</span>
            </Link>
          </li>
        ))}
      </ol>
    </details>
  );
}
