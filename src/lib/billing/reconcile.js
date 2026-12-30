import { dbConnect } from "../db.js";
import { alertOwner } from "../security-events.js";
import { billingMode } from "./config.js";
import { stripeClient, reconcile } from "./stripe.js";

export async function reconcileAccounts() {
  if (!billingMode()) return { state: "disabled" };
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
    return { checked, failed };
  } catch {
    await alertOwner("stripe_reconciliation_failed");
    return { ok: false, failed: 1 };
  }
}
