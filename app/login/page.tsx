import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { logIn } from "@/app/actions";
import { ActionForm } from "@/components/client";
import { Welcome } from "@/components/shell";
import { currentUser } from "@/lib/auth";
import { hasUsers } from "@/lib/data";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  if (!(await hasUsers())) redirect("/signup");
  return (
    <Welcome title="Log in">
        <ActionForm action={logIn} submit="Log in" fields={[
          { name: "username", label: "Username", autoComplete: "username", autoCapitalize: "none", required: true },
          { name: "password", label: "Password", type: "password", autoComplete: "current-password", required: true },
        ]} />
        <p className="muted small">New here? Open the invite link someone in the group sent you. Forgot your password? Ask the person who runs the group for a reset link.</p>
    </Welcome>
  );
}
