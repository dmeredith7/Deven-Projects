import type { Metadata } from "next";
import { resetPassword } from "@/app/actions";
import { ActionForm } from "@/components/client";

export const metadata: Metadata = { title: "New password" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main>
      <div className="narrow">
        <h1>Choose a new password</h1>
        <ActionForm action={resetPassword} submit="Save password" hidden={{ token: (await params).token }} fields={[
          { name: "password", label: "New password", type: "password", autoComplete: "new-password", minLength: 8, required: true, hint: "At least 8 characters" },
        ]} />
      </div>
    </main>
  );
}
