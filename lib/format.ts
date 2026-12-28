export const num = (n: number) => n.toLocaleString("en-US");

export const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

export function ago(date: Date | null): string {
  if (!date) return "never synced";
  const min = Math.floor((Date.now() - date.getTime()) / 60000);
  if (min < 1) return "synced just now";
  if (min < 60) return `synced ${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `synced ${h} hr ago`;
  const d = Math.floor(h / 24);
  return `synced ${d} day${d === 1 ? "" : "s"} ago`;
}
