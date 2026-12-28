import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { query } from "./db";

const COOKIE = "session";
const SESSION_DAYS = 90;
const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export type User = {
  id: number; username: string; name: string; time_zone: string;
  is_owner: boolean; sync_code: string; last_sync: Date | null;
};

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");

/** Short code without look-alike characters, for things people copy by hand. */
export function randomCode(length: number): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789ABCD"; // no i, l, o, 0, 1
  let out = "";
  while (out.length < length) {
    for (const b of randomBytes(length)) if (b < 245 && out.length < length) out += alphabet[b % 35];
  }
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":").map((p) => Buffer.from(p, "hex"));
  return timingSafeEqual(await scryptAsync(password, salt, 64), hash);
}

export async function startSession(userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await query("delete from sessions where expires_at < now()");
  await query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [sha256(token), userId, expires]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", expires,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query("delete from sessions where token_hash = $1", [sha256(token)]);
  jar.delete(COOKIE);
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [user] = await query<User>(
    `select u.id, u.username, u.name, u.time_zone, u.is_owner, u.sync_code, u.last_sync
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`, [sha256(token)]);
  return user ?? null;
});

export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect("/login");
}

export async function requireOwner(): Promise<User> {
  const user = await requireUser();
  if (!user.is_owner) redirect("/");
  return user;
}
