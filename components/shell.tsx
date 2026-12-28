import Link from "next/link";
import type { ReactNode } from "react";
import { logOut } from "@/app/actions";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <div>
          <Link href="/" className="brand">8K Club</Link>
          <nav aria-label="Main">
            <Link href="/setup">My sync</Link>
            <Link href="/group">Group</Link>
            <form action={logOut}><button>Log out</button></form>
          </nav>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
