import { shareable } from "@/lib/marketing/instagram";
import { collection, marketingActive, connections } from "@/lib/marketing/control";
import { graphic } from "@/lib/marketing/art";
import { renderReel } from "@/lib/marketing/video";
import { store } from "@/lib/db";

export const maxDuration = 100;
export async function GET(request, context) {
  const { id } = await context.params;
  const q = new URL(request.url).searchParams;
  const missing = () => new Response(null, { status: 404 });
  if (
    !connections().instagram ||
    !/^[a-z0-9-]{1,80}$/.test(id) ||
    !/^[a-f0-9]{64}$/.test(q.get("ticket"))
  )
    return missing();
  const doc = await store().get(collection("drafts"), id);
  if (!shareable(doc, q.get("ticket"), Date.now()) || !(await marketingActive())) return missing();
  const reel = doc.design === "reel";
  const bytes = reel
    ? await renderReel(doc)
    : graphic(doc, q.get("slide") === "2" ? 1 : 0).toBuffer("image/jpeg", 95);
  return new Response(bytes, {
    headers: {
      "Content-Type": reel ? "video/mp4" : "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
