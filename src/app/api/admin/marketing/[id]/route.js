import { endpoint } from "@/lib/api";
import { asset } from "@/lib/marketing/service";
import { check } from "@/lib/marketing/control";
import { png, graphic } from "@/lib/marketing/art";
import { renderReel } from "@/lib/marketing/video";
export const runtime = "nodejs";
export const maxDuration = 100;
export const GET = endpoint(
  async ({ user, request, params }) => {
    const doc = await asset(user, params.id);
    const q = new URL(request.url).searchParams;
    const video = q.get("format") === "mp4",
      slide = q.get("slide") === "2" ? 1 : 0,
      preview = q.has("preview");
    check(!video || doc.design === "reel");
    check(!slide || doc.design !== "post");
    check(!q.has("v") || q.get("v") === String(doc.v), "Actualiza la vista previa.", 409);
    const bytes = video
      ? await renderReel(doc)
      : doc.design === "reel"
        ? graphic(doc, 0, slide ? 9 : 2.5).toBuffer("image/png")
        : png(doc, slide);
    const file = doc.id + (video ? ".mp4" : "-0" + (slide + 1) + ".png");
    return new Response(bytes, {
      headers: {
        "Content-Type": video ? "video/mp4" : "image/png",
        "Content-Disposition": (preview ? "inline" : "attachment") + '; filename="' + file + '"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  },
  { admin: true, group: "asset", limit: 60 },
);
