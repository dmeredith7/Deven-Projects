"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition, type InputHTMLAttributes } from "react";
import { removePhoto, savePhoto, type FormState } from "@/app/actions";
import { dayLabel, num } from "@/lib/format";
import { GOAL } from "@/lib/steps";

type Field = InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; hint?: string };

export function ActionForm({ action, submit, fields = [], hidden = {}, plain, savedText }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  submit: string; fields?: Field[]; hidden?: Record<string, string>; plain?: boolean; savedText?: string;
}) {
  const [state, run, pending] = useActionState(action, {});
  const [timeZone, setTimeZone] = useState("");
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return (
    <form action={run} className="stack">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <input type="hidden" name="timeZone" value={timeZone} />
      {fields.map(({ label, hint, ...input }) => (
        <label key={input.name}>
          {label}
          <input {...input} defaultValue={state.values?.[input.name] ?? input.defaultValue} />
          {hint && <small>{hint}</small>}
        </label>
      ))}
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.saved && <p className="good" role="status" style={{ margin: 0 }}>{savedText}</p>}
      {state.link ? <CopyText text={state.link} /> : (
        <div><button className={plain ? "btn plain" : "btn"} disabled={pending}>{pending ? "Working…" : submit}</button></div>
      )}
    </form>
  );
}

export function CopyText({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setLabel("Copied");
    } catch {
      setLabel("Select and copy");
    }
    setTimeout(() => setLabel("Copy"), 2000);
  }
  return (
    <div className="copy">
      <code>{text}</code>
      <button type="button" className="btn plain" onClick={copy} aria-live="polite">{label}</button>
    </div>
  );
}

export function ConfirmButton({ action, hidden = {}, label, question }: {
  action: (f: FormData) => Promise<void>; hidden?: Record<string, string>; label: string; question: string;
}) {
  return (
    <form action={action} onSubmit={(e) => { if (!confirm(question)) e.preventDefault(); }}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className="btn danger">{label}</button>
    </form>
  );
}

const TABS = [
  { href: "/", label: "Today", icon: "M4 19V9m8 10V5m8 14v-7" },
  { href: "/year", label: "Stats", icon: "M8 4h8v5a4 4 0 0 1-8 0zM8 5H4v1a4 4 0 0 0 4 4m8-5h4v1a4 4 0 0 1-4 4m-4 3v4m-4 3h8" },
  { href: "/challenge", label: "Challenge", icon: "M6 21V4h12l-3 4 3 4H6" },
  { href: "/group", label: "Group", icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7m-6 9a6 6 0 0 1 12 0m1-9a3 3 0 0 0 0-6m5 14a5 5 0 0 0-4-5" },
];

export function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d={t.icon} /></svg>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function SyncLink() {
  return <Link href="/setup" className="quiet" aria-current={usePathname() === "/setup" ? "page" : undefined}>My sync</Link>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A year on one screen: a row per month, a square per day. */
export function YearGrid({ year, days, today, averages }: {
  year: number; days: { day: string; steps: number }[]; today: string; averages: (number | null)[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const byDay = new Map(days.map((d) => [d.day, d.steps]));
  const pick = (e: React.PointerEvent) => {
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-day]");
    if (cell?.dataset.day) setPicked(cell.dataset.day);
  };
  const steps = picked ? byDay.get(picked) : undefined;
  return (
    <div>
      <p className="picked">
        {picked ? <><strong>{dayLabel(picked)}</strong>: {steps === undefined ? "no data" : `${num(steps)} steps${steps >= GOAL ? ", goal hit" : ""}`}</>
          : <span className="muted">Tap a square to see that day.</span>}
      </p>
      <div className="year" role="img" aria-label={`Every day of ${year}. The monthly numbers are in the table below.`} onPointerDown={pick} onPointerMove={pick}>
        {MONTHS.map((name, m) => {
          const prefix = `${year}-${String(m + 1).padStart(2, "0")}-`;
          const length = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
          return (
            <div key={name} className="month">
              <span className="muted">{name}</span>
              <div className="cells">
                {Array.from({ length }, (_, i) => {
                  const day = prefix + String(i + 1).padStart(2, "0");
                  const n = byDay.get(day);
                  const level = day > today ? "later" : n === undefined ? "none" : n >= GOAL ? "hit" : n >= GOAL / 2 ? "half" : "low";
                  return <i key={day} data-day={day > today ? undefined : day} className={`${level}${day === picked ? " on" : ""}`} />;
                })}
              </div>
              <span className="num">{averages[m] === null ? "" : num(averages[m]!)}</span>
            </div>
          );
        })}
      </div>
      <p className="key">
        <span><i className="hit" />8,000 or more</span><span><i className="half" />4,000 to 7,999</span><span><i className="low" />Under 4,000</span><span><i className="none" />No data</span>
      </p>
      <p className="muted small">The number beside each month is the daily average.</p>
    </div>
  );
}

/** Crops to a centered square and shrinks it. Redrawing also drops hidden data such as where it was taken. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
    return await new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("no image"))), "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoPicker({ hasPhoto }: { hasPhoto: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const pick = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setError("");
    start(async () => {
      try {
        const data = new FormData();
        data.set("photo", await shrink(file), "photo.jpg");
        setError((await savePhoto(data)).error ?? "");
      } catch {
        setError("That photo couldn't be opened. Try another.");
      }
    });
  };
  return (
    <div>
      <div className="actions">
        <label className="btn plain file">
          {pending ? "Saving…" : hasPhoto ? "Change photo" : "Add a photo"}
          <input type="file" accept="image/*" className="sr" disabled={pending} onChange={(e) => pick(e.currentTarget)} />
        </label>
        {hasPhoto && <button type="button" className="btn plain" disabled={pending} onClick={() => start(() => removePhoto())}>Remove</button>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

/** Reloads the numbers when someone comes back to the tab, and once a minute while it is open. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 60_000);
    return () => { document.removeEventListener("visibilitychange", refresh); clearInterval(timer); };
  }, [router]);
  return null;
}

export function StepChart({ days }: { days: { day: string; steps: number | null }[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const peak = Math.max(GOAL * 1.25, ...days.map((d) => d.steps ?? 0));
  const step = peak <= 12_000 ? 4000 : peak <= 24_000 ? 8000 : Math.ceil(peak / 3 / 8000) * 8000;
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const pct = (n: number) => `${(n / top) * 100}%`;

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * days.length);
    setPicked(Math.min(days.length - 1, Math.max(0, i)));
  };
  const d = picked === null ? null : days[picked];

  return (
    <div>
      <p className="readout">
        {d ? <><strong>{dayLabel(d.day)}</strong>: {d.steps === null ? "no data" : `${num(d.steps)} steps${d.steps >= GOAL ? ", goal hit" : `, ${num(GOAL - d.steps)} short`}`}</>
          : <span className="muted">Tap a bar to see that day.</span>}
      </p>
      <div className="chart" role="img" aria-label={`Steps per day for the last ${days.length} days. The same numbers are in the table below.`}>
        {ticks.map((t) => (
          <div key={t}>
            {t > 0 && <div className="grid" style={{ bottom: pct(t) }} />}
            <span className="tick" style={{ top: `${100 - (t / top) * 100}%` }}>{num(t)}</span>
          </div>
        ))}
        <div className="bars" onPointerDown={pick} onPointerMove={pick} onPointerLeave={(e) => { if (e.pointerType === "mouse") setPicked(null); }}>
          {days.map((x, i) => (
            <span key={x.day} className={i === picked ? "on" : undefined}>
              {!!x.steps && <b className={x.steps >= GOAL ? "hit" : undefined} style={{ height: pct(x.steps) }} />}
            </span>
          ))}
        </div>
        <div className="goal" style={{ bottom: pct(GOAL) }} />
      </div>
      <div className="xaxis" aria-hidden>
        <span>{dayLabel(days[0].day, { month: "short", day: "numeric" })}</span><span>Today</span>
      </div>
      <p className="key">
        <span><i className="hit" />Goal hit</span><span><i />Under goal</span><span><i className="line" /> Goal: {num(GOAL)}</span>
      </p>
    </div>
  );
}
