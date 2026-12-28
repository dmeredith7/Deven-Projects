import { GOAL } from "@/lib/steps";

type Person = { id: number; name: string; photo: string | null };

/** Decorative: the person's name is always written next to it. */
export function Avatar({ person, size }: { person: Person; size: number }) {
  const style = { width: size, height: size, fontSize: size * 0.45 };
  if (person.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar" style={style} src={`/avatar/${person.id}?v=${person.photo}`} alt="" width={size} height={size} />;
  }
  const words = person.name.split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ""].map((w) => [...(w ?? "")][0] ?? "").join("");
  return <span className={`avatar tint${person.id % 6}`} style={style} aria-hidden>{initials.toUpperCase()}</span>;
}

/** The ring fills as today's steps approach the goal. The numbers beside it say the same thing. */
export function RingAvatar({ person, steps, size }: { person: Person; steps: number | null; size: number }) {
  const share = Math.min(1, (steps ?? 0) / GOAL);
  const fill = share >= 1 ? "var(--hit)" : "var(--going)";
  return (
    <span className="ring" style={{ background: `conic-gradient(${fill} ${share * 360}deg, var(--ring) 0)` }}>
      <Avatar person={person} size={size} />
    </span>
  );
}
