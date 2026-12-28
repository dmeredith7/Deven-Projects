import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { AutoRefresh } from "@/components/client";
import { Shell } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getParticipants, type Participant } from "@/lib/data";
import { ago, dayLabel, num } from "@/lib/format";
import { GOAL, todayIn } from "@/lib/steps";

export default async function Dashboard() {
  const me = await requireUser();
  const people = await getParticipants();
  const done = people.filter((p) => (p.stats.today ?? 0) >= GOAL).length;

  return (
    <Shell>
      <AutoRefresh />
      <div>
        <p className="muted" style={{ margin: 0 }}>{dayLabel(todayIn(me.time_zone), { weekday: "long", month: "long", day: "numeric" })}</p>
        <h1>{done} of {people.length} hit {num(GOAL)} today</h1>
      </div>
      {!me.last_sync && (
        <div className="panel">
          <h2>Connect your iPhone</h2>
          <p>Your steps won’t show up until you add the Shortcut. It takes a few minutes, once.</p>
          <Link className="btn" href="/setup">Set up my sync</Link>
        </div>
      )}
      <ul className="people">
        {people.map((p) => <li key={p.id}><Row p={p} mine={p.id === me.id} /></li>)}
      </ul>
      {people.length === 1 && <p>It’s just you so far. <Link href="/group">Get the invite link</Link> to bring in family and friends.</p>}
    </Shell>
  );
}

function Row({ p, mine }: { p: Participant; mine: boolean }) {
  const { today, streak, recent } = p.stats;
  const hit = (today ?? 0) >= GOAL;
  const weekHits = recent.filter((d) => (d.steps ?? 0) >= GOAL).length;
  return (
    <Link href={`/p/${p.username}`} className="person">
      <div className="row middle">
        <span className="who"><Avatar person={p} size={40} /><span className="name">{p.name}{mine && <span className="muted"> (you)</span>}</span></span>
        <span className="num">{today === null ? <span className="muted">–<span className="sr">no steps yet</span></span> : num(today)}</span>
      </div>
      <div className={hit ? "meter done" : "meter"} aria-hidden><span style={{ width: `${Math.min(100, ((today ?? 0) / GOAL) * 100)}%` }} /></div>
      <div className="row wrap small">
        <span>
          {hit ? <span className="good">✓ Goal hit</span> : today === null ? "Nothing in yet today" : `${num(GOAL - today)} to go`}
          <span className="muted"> · {streak > 0 ? `${streak}-day streak` : "no streak"} · {ago(p.last_sync)}</span>
        </span>
        <span className="week" role="img" aria-label={`Hit the goal on ${weekHits} of the last 7 days`}>
          {recent.map((d) => {
            const ok = (d.steps ?? 0) >= GOAL;
            return <i key={d.day} className={ok ? "hit" : undefined}>{ok ? "✓" : dayLabel(d.day, { weekday: "narrow" })}</i>;
          })}
        </span>
      </div>
    </Link>
  );
}
