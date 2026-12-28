import type { Metadata } from "next";
import { createResetLink, newInviteLink, removeMember } from "@/app/actions";
import { ActionForm, ConfirmButton, CopyText } from "@/components/client";
import { Shell } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { getParticipants, getSetting, siteUrl } from "@/lib/data";

export const metadata: Metadata = { title: "Group" };

export default async function GroupPage() {
  const me = await requireUser();
  const [people, invite, site] = await Promise.all([getParticipants(), getSetting("invite_code"), siteUrl()]);
  people.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Shell>
      <h1>Group</h1>
      <section className="panel">
        <h2>Invite link</h2>
        <p>Send this to family and friends. Anyone with it can join and see everyone’s steps.</p>
        <CopyText text={`${site}/signup?invite=${invite}`} />
        {me.is_owner && <ConfirmButton action={newInviteLink} label="Replace this link" question="The current invite link will stop working. Replace it?" />}
      </section>
      <section className="panel">
        <h2>Members ({people.length})</h2>
        <ul className="members">
          {people.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong> <span className="muted">@{p.username}{p.is_owner && " · runs the group"}</span>
              {me.is_owner && p.id !== me.id && (
                <div className="actions">
                  <ActionForm action={createResetLink} submit="Password reset link" plain hidden={{ id: String(p.id) }} />
                  <ConfirmButton action={removeMember} hidden={{ id: String(p.id) }} label="Remove" question={`Remove ${p.name} and delete their step history? This can't be undone.`} />
                </div>
              )}
            </li>
          ))}
        </ul>
        {me.is_owner && people.length > 1 && <p className="muted small">Reset links work once and last 24 hours. Send them privately.</p>}
      </section>
    </Shell>
  );
}
