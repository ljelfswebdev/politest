import { validInbox } from "@/lib/admin/structure";
import { siteOrigin } from "@/lib/site-origin";

export const dynamic = "force-dynamic";

export function GET() {
  const address = process.env.SECURITY_CONTACT_EMAIL || process.env.SUPPORT_EMAIL;
  const contact = validInbox(address) ? "mailto:" + address : siteOrigin() + "/contacto";
  const lines = [
    "Contact: " + contact,
    "Expires: " + new Date(Date.now() + 180 * 86400000).toISOString(),
    "Preferred-Languages: es, en",
    "Canonical: " + siteOrigin() + "/.well-known/security.txt",
  ];
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
