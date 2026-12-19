import { constantMatch } from "@/lib/auth";
import { json } from "@/lib/api";
import { daily } from "@/lib/marketing/service";
export const maxDuration = 120;
export async function GET(request) {
  if (
    !(process.env.CRON_SECRET?.length >= 32) ||
    !constantMatch(request.headers.get("authorization"), "Bearer " + process.env.CRON_SECRET)
  )
    return json({ ok: false }, 403);
  const result = await daily();
  return json(result, result.state === "failed" ? 503 : 200);
}
