import { paymentsEnabled } from "@/lib/billing/stripe";
import { json } from "@/lib/api";
import { constantMatch } from "@/lib/auth";
import { dbConnect } from "@/lib/db";
import { stripeClient, reconcile } from "@/lib/billing/stripe";
import { alertOwner } from "@/lib/security-events";
export const maxDuration = 300;
export async function POST(req) {
  if (
    !(process.env.CRON_SECRET?.length >= 32) ||
    !constantMatch(req.headers.get("authorization"), "Bearer " + process.env.CRON_SECRET)
  )
    return json({ ok: false }, 403);
  if (!paymentsEnabled) return json({ state: "disabled" });
  try {
    const client = await stripeClient(),
      m = await dbConnect();
    let checked = 0,
      failed = 0;
    for await (const u of m.connection.db
      .collection("users")
      .find({ "billing.customer": { $exists: true } })) {
      try {
        await reconcile(u, client);
        checked++;
      } catch {
        failed++;
      }
    }
    if (failed) await alertOwner("stripe_reconciliation_failed");
    return json({ checked, failed }, failed ? 503 : 200);
  } catch {
    await alertOwner("stripe_reconciliation_failed");
    return json({ ok: false }, 503);
  }
}

export const GET = POST;
