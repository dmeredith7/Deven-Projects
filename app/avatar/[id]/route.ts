import { currentUser } from "@/lib/auth";
import { query } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Log in first.", { status: 401 });
  const id = (await params).id;
  const [photo] = /^\d{1,9}$/.test(id) ? await query<{ image: Buffer }>("select image from photos where user_id = $1", [Number(id)]) : [];
  if (!photo) return new Response("No photo.", { status: 404 });
  // The address changes with every new photo (?v=), so a copy can be kept for good.
  return new Response(new Uint8Array(photo.image), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
