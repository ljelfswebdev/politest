import { json } from "@/lib/api";
import { constantMatch } from "@/lib/auth";
import { reconcileAccounts } from "@/lib/billing/reconcile";

export const maxDuration = 300;
export async function POST(req) {
  if (
    !(process.env.CRON_SECRET?.length >= 32) ||
    !constantMatch(req.headers.get("authorization"), "Bearer " + process.env.CRON_SECRET)
  )
    return json({ ok: false }, 403);
  const result = await reconcileAccounts();
  return json(result.ok === false ? { ok: false } : result, result.failed ? 503 : 200);
}

export const GET = POST;
