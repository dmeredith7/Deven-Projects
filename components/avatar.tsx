type Props = { person: { id: number; name: string; photo: string | null }; size: number };

/** Decorative: the person's name is always written next to it. */
export function Avatar({ person, size }: Props) {
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (person.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar" style={style} src={`/avatar/${person.id}?v=${person.photo}`} alt="" width={size} height={size} />;
  }
  const words = person.name.split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words.at(-1) : ""].map((w) => [...(w ?? "")][0] ?? "").join("");
  return <span className="avatar" style={style} aria-hidden>{initials.toUpperCase()}</span>;
}
