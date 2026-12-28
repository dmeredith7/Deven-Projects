import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signUp } from "@/app/actions";
import { ActionForm } from "@/components/client";
import { Welcome } from "@/components/shell";
import { currentUser } from "@/lib/auth";
import { getSetting, hasUsers } from "@/lib/data";

export const metadata: Metadata = { title: "Join" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  if (await currentUser()) redirect("/");
  const invite = String((await searchParams).invite ?? "");
  const first = !(await hasUsers());
  if (!first && invite !== (await getSetting("invite_code"))) {
    return (
      <Welcome title="You need an invite link">
          <p>Ask someone in the group for the current link. Already joined? <Link href="/login">Log in</Link></p>
      </Welcome>
    );
  }
  return (
    <Welcome title={first ? "Start your group" : "Join the challenge"}>
        <p>8,000 steps a day. Everyone in the group can see everyone’s daily steps.</p>
        <ActionForm action={signUp} submit="Create my login" hidden={{ invite }} fields={[
          { name: "name", label: "Your name", autoComplete: "name", maxLength: 40, required: true, hint: "What the group will see" },
          { name: "username", label: "Username", autoComplete: "username", autoCapitalize: "none", maxLength: 20, required: true, hint: "Letters, numbers and underscores" },
          { name: "password", label: "Password", type: "password", autoComplete: "new-password", minLength: 8, required: true, hint: "At least 8 characters" },
        ]} />
        {!first && <p className="small">Already joined? <Link href="/login">Log in</Link></p>}
    </Welcome>
  );
}
