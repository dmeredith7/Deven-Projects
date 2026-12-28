import { query, transaction } from "@/lib/db";
import { num } from "@/lib/format";
import { GOAL, parseSync, todayIn } from "@/lib/steps";

// Replies are plain sentences because the Shortcut shows them as a notification.
const reply = (message: string, status = 200) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 20_000) return reply("Too much data. In Find Health Samples, set Group By to Day.", 413);

  let body: { code?: unknown; steps?: unknown } | null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object") return reply("The Shortcut's Request Body should be JSON with code and steps.", 400);

  const code = typeof body.code === "string" ? body.code.trim() : "";
  const [user] = await query<{ id: number; time_zone: string }>("select id, time_zone from users where sync_code = $1", [code]);
  if (!user) return reply("Sync code not recognized. Copy it again from the My sync page.", 401);

  const today = todayIn(user.time_zone);
  // A field holding a single number can arrive as a number rather than text.
  const parsed = parseSync(typeof body.steps === "number" ? String(body.steps) : body.steps, today);
  if (!parsed.ok) return reply(parsed.error, 400);

  await transaction(async (c) => {
    await c.query(
      `insert into steps (user_id, day, steps)
       select $1, d, s from unnest($2::date[], $3::int[]) as t(d, s)
       on conflict (user_id, day) do update set steps = excluded.steps, updated_at = now()`,
      [user.id, parsed.days.map((d) => d.day), parsed.days.map((d) => d.steps)]);
    await c.query("update users set last_sync = now() where id = $1", [user.id]);
  });

  const now = parsed.days.find((d) => d.day === today)?.steps;
  if (now === undefined) return reply("Synced. No steps recorded yet today.");
  return reply(now >= GOAL ? `Synced: ${num(now)} steps today. Goal hit!` : `Synced: ${num(now)} steps today, ${num(GOAL - now)} to go.`);
}
