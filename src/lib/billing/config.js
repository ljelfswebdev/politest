import { deployment } from "../deployment.js";
import { siteOrigin } from "../site-origin.js";
import { plusTerms } from "./periods.js";

export const billingEvents = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
];

export function stripeMode(env = process.env) {
  const key = env.STRIPE_SECRET_KEY || "";
  const prices = plusTerms.map((term) => env[term.priceKey]);
  if (
    !/^whsec_[\w]+$/.test(env.STRIPE_WEBHOOK_SECRET || "") ||
    !prices.every((p) => /^price_[\w]+$/.test(p)) ||
    new Set(prices).size !== prices.length
  )
    return null;
  if (/^sk_live_[\w]+$/.test(key)) return "live";
  if (/^sk_test_[\w]+$/.test(key)) return "test";
  return null;
}

export function billingMode(env = process.env) {
  const mode = stripeMode(env);
  if (!mode || env.POLITEST_DEMO === "1") return null;
  if (env.POLITEST_DISABLE_EXTERNAL === "1") {
    return mode === "test" && globalThis.__politestTestAdapter?.stripeHttp ? mode : null;
  }
  if (mode === "test") return deployment(env) === "production" ? null : mode;
  if (deployment(env) !== "production" || !env.NEXT_PUBLIC_SITE_URL) return null;
  try {
    return siteOrigin(env).startsWith("https://") ? mode : null;
  } catch {
    return null;
  }
}

export function checkoutEnabled(env = process.env) {
  const mode = billingMode(env);
  // The legacy opt-out pauses new sales. Existing subscribers can still cancel.
  return mode === "test" || (mode === "live" && env.POLITEST_LIVE !== "no");
}
