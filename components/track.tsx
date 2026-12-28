import { Avatar } from "./avatar";
import type { Participant } from "@/lib/data";
import { GOAL } from "@/lib/steps";

const END = GOAL * 1.25; // the track runs a little past the finish line
const SIZE = 36;
const GAP = 0.15; // how close, along the track, two people can be in one lane

/** Everyone's place today. Decorative: the list below has the same numbers in words. */
export function Track({ people }: { people: Participant[] }) {
  const lanes: number[] = []; // position of the last runner placed in each lane
  const runners = people
    .filter((p) => p.stats.today !== null)
    .map((p) => ({ p, x: Math.min(1, p.stats.today! / END) }))
    .sort((a, b) => a.x - b.x)
    .map((r) => {
      let lane = lanes.findIndex((x) => r.x - x >= GAP);
      if (lane === -1) lane = lanes.length;
      lanes[lane] = r.x;
      return { ...r, lane };
    });
  const count = Math.max(2, lanes.length);
  const at = (x: number) => `calc((100% - ${SIZE}px) * ${x})`;
  return (
    <div className="track" style={{ height: count * 46 }} aria-hidden>
      {Array.from({ length: count + 1 }, (_, i) => <i key={i} className="lane" style={{ top: `${(i / count) * 100}%` }} />)}
      <div className="finish" style={{ left: `calc((100% - ${SIZE}px) * ${GOAL / END} + ${SIZE / 2}px)` }}><span>8,000</span></div>
      {runners.map(({ p, x, lane }) => (
        <span key={p.id} className="runner" style={{ left: at(x), top: lane * 46 + 5 }}><Avatar person={p} size={SIZE} /></span>
      ))}
      {runners.length === 0 && <p>No one is on the track yet today.</p>}
    </div>
  );
}
