"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endSession, hashPassword, randomCode, randomToken, requireOwner, requireUser, sha256, startSession, verifyPassword } from "@/lib/auth";
import { siteUrl } from "@/lib/data";
import { query, SIGNUP_LOCK, transaction } from "@/lib/db";

export type FormState = { error?: string; link?: string; saved?: boolean; values?: Record<string, string> };

const field = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const password = (f: FormData) => String(f.get("password") ?? "");

function timeZone(f: FormData): string | null {
  const tz = field(f, "timeZone");
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz || null;
  } catch {
    return null;
  }
}

function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "Use at least 8 characters for your password.";
  if (pw.length > 200) return "That password is too long.";
  return null;
}

export async function signUp(_: FormState, f: FormData): Promise<FormState> {
  const name = field(f, "name");
  const username = field(f, "username").toLowerCase();
  const values = { name, username };
  const pw = password(f);
  if (!name || name.length > 40) return { error: "Enter your name (up to 40 characters).", values };
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return { error: "Usernames are 3–20 letters, numbers or underscores.", values };
  const problem = passwordProblem(pw);
  if (problem) return { error: problem, values };
  const hash = await hashPassword(pw);

  const result = await transaction(async (c) => {
    // One sign-up at a time, so two people can't both become the first (owner) account.
    await c.query("select pg_advisory_xact_lock($1)", [SIGNUP_LOCK]);
    const first = (await c.query("select 1 from users limit 1")).rowCount === 0;
    if (first) {
      await c.query("insert into settings values ('invite_code', $1) on conflict (key) do update set value = excluded.value", [randomCode(16)]);
    } else {
      const invite = await c.query("select 1 from settings where key = 'invite_code' and value = $1", [field(f, "invite")]);
      if (!invite.rowCount) return "This invite link is no longer valid. Ask for a new one.";
    }
    const r = await c.query<{ id: number }>(
      `insert into users (username, name, password_hash, time_zone, is_owner, sync_code)
       values ($1, $2, $3, $4, $5, $6) on conflict (username) do nothing returning id`,
      [username, name, hash, timeZone(f) ?? "America/New_York", first, randomCode(24)]);
    return r.rows[0]?.id ?? "That username is taken. Try another.";
  });
  if (typeof result === "string") return { error: result, values };
  await startSession(result);
  redirect("/setup");
}

export async function logIn(_: FormState, f: FormData): Promise<FormState> {
  const username = field(f, "username").toLowerCase().slice(0, 50);
  const values = { username };
  await query("delete from login_failures where at < now() - interval '15 minutes'");
  const [{ n }] = await query<{ n: number }>("select count(*)::int as n from login_failures where username = $1", [username]);
  if (n >= 10) return { error: "Too many tries. Wait 15 minutes, then try again.", values };

  const [user] = await query<{ id: number; password_hash: string }>("select id, password_hash from users where username = $1", [username]);
  if (!user || !(await verifyPassword(password(f), user.password_hash))) {
    await query("insert into login_failures (username) values ($1)", [username]);
    return { error: "That username and password don't match.", values };
  }
  await query("delete from login_failures where username = $1", [username]);
  const tz = timeZone(f);
  if (tz) await query("update users set time_zone = $1 where id = $2", [tz, user.id]);
  await startSession(user.id);
  redirect("/");
}

export async function logOut() {
  await endSession();
  redirect("/login");
}

export async function resetPassword(_: FormState, f: FormData): Promise<FormState> {
  const pw = password(f);
  const problem = passwordProblem(pw);
  if (problem) return { error: problem };
  const hash = await hashPassword(pw);
  const userId = await transaction(async (c) => {
    const r = await c.query<{ user_id: number }>(
      "delete from password_resets where token_hash = $1 and expires_at > now() returning user_id", [sha256(field(f, "token"))]);
    const id = r.rows[0]?.user_id;
    if (!id) return null;
    await c.query("update users set password_hash = $1 where id = $2", [hash, id]);
    await c.query("delete from sessions where user_id = $1", [id]);
    await c.query("delete from password_resets where user_id = $1", [id]);
    await c.query("delete from login_failures where username = (select username from users where id = $1)", [id]);
    return id;
  });
  if (!userId) return { error: "This reset link has expired or was already used. Ask for a new one." };
  await startSession(userId);
  redirect("/");
}

const MAX_PHOTO_BYTES = 200_000;

/** The browser has already cropped and shrunk the picture to a small JPEG. */
export async function savePhoto(f: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  const file = f.get("photo");
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_PHOTO_BYTES) return { error: "That photo couldn't be used. Try another." };
  const image = Buffer.from(await file.arrayBuffer());
  if (image.readUIntBE(0, 3) !== 0xffd8ff) return { error: "That photo couldn't be used. Try another." };
  await query(
    `insert into photos (user_id, image) values ($1, $2)
     on conflict (user_id) do update set image = excluded.image, updated_at = now()`, [user.id, image]);
  revalidatePath("/", "layout");
  return {};
}

export async function removePhoto() {
  const user = await requireUser();
  await query("delete from photos where user_id = $1", [user.id]);
  revalidatePath("/", "layout");
}

export async function createResetLink(_: FormState, f: FormData): Promise<FormState> {
  await requireOwner();
  const token = randomToken();
  const rows = await query(
    `insert into password_resets (token_hash, user_id, expires_at)
     select $1, id, now() + interval '24 hours' from users where id = $2 returning user_id`, [sha256(token), Number(field(f, "id")) || 0]);
  if (!rows.length) return { error: "That person is no longer in the group." };
  return { link: `${await siteUrl()}/reset/${token}` };
}

export async function removeMember(f: FormData) {
  const owner = await requireOwner();
  await query("delete from users where id = $1 and id <> $2", [Number(field(f, "id")) || 0, owner.id]);
  revalidatePath("/group");
}

export async function newInviteLink() {
  await requireOwner();
  await query("update settings set value = $1 where key = 'invite_code'", [randomCode(16)]);
  revalidatePath("/group");
}

export async function saveShortcutLink(_: FormState, f: FormData): Promise<FormState> {
  await requireOwner();
  const url = field(f, "url");
  if (!/^https:\/\/www\.icloud\.com\/shortcuts\/[A-Za-z0-9-]+\/?$/.test(url)) {
    return { error: "That doesn't look like a Shortcut link. It starts with https://www.icloud.com/shortcuts/", values: { url } };
  }
  await query("insert into settings values ('shortcut_url', $1) on conflict (key) do update set value = excluded.value", [url]);
  revalidatePath("/setup");
  return { saved: true, values: { url } };
}
