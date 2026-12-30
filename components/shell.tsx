import Link from "next/link";
import type { ReactNode } from "react";
import { logOut } from "@/app/actions";
import type { YearRange } from "@/lib/data";
import { SyncLink, Tabs } from "./client";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <div>
          <Link href="/" className="brand">8K Club</Link>
          <Tabs />
          <div className="account">
            <SyncLink />
            <form action={logOut}><button className="quiet">Log out</button></form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}

/** Log in, sign up and password pages. */
export function Welcome({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="hero welcome"><div><span className="brand">8K Club</span><h1>{title}</h1></div></header>
      <main className="narrow">{children}</main>
    </>
  );
}

export function YearPicker({ range, path }: { range: YearRange; path: string }) {
  const { year, first, current } = range;
  if (first === current) return null;
  return (
    <nav className="years" aria-label="Choose a year">
      {Array.from({ length: current - first + 1 }, (_, i) => first + i).map((y) => (
        <Link key={y} href={`${path}?year=${y}`} scroll={false} aria-current={y === year ? "page" : undefined}>{y}</Link>
      ))}
    </nav>
  );
}
