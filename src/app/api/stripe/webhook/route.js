import { readLimitedText } from "@/lib/request-security";
import { alertOwner } from "@/lib/security-events";
import { billingMode } from "@/lib/billing/config";
import { json } from "@/lib/api";
import { billingEvent, stripeClient } from "@/lib/billing/stripe";
export async function POST(request) {
  if (!billingMode()) return json({ ok: false }, 404);
  const sig = request.headers.get("stripe-signature");
  if (!sig || Number(request.headers.get("content-length")) > 1000000)
    return json({ ok: false }, 400);
  let raw;
  try {
    raw = await readLimitedText(request, 1000000);
  } catch (error) {
    return json({ ok: false }, error.status === 413 ? 413 : 400);
  }
  let stripe, event;
  try {
    stripe = await stripeClient();
  } catch {
    return json({ ok: false }, 503);
  }
  try {
    event = stripe.webhooks.constructEvent(raw, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return json({ ok: false }, 400);
  }
  try {
    await billingEvent(event, stripe);
    return json({ ok: true });
  } catch {
    await alertOwner("stripe_webhook_failed");
    return json({ ok: false }, 503);
  }
}
