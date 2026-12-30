import { fee } from "../learning/constants.js";
import { plusTerms } from "./periods.js";
export { fee };

export function termForPrice(id, config = process.env) {
  if (!id) return undefined;
  const matches = plusTerms.filter((term) => config[term.priceKey] === id);
  return matches.length === 1 ? matches[0] : undefined;
}

export function matchesTerm(price, term, config = process.env) {
  return Boolean(
    term &&
    termForPrice(price?.id, config) === term &&
    typeof price.product === "string" &&
    price.product &&
    (!config.STRIPE_PRODUCT_ID || price.product === config.STRIPE_PRODUCT_ID) &&
    (!price.billing_scheme || price.billing_scheme === "per_unit") &&
    !price.transform_quantity &&
    (!price.recurring?.usage_type || price.recurring.usage_type === "licensed") &&
    price.currency === "eur" &&
    price.unit_amount === term.amount &&
    price.recurring?.interval === (term.months === 12 ? "year" : "month") &&
    price.recurring.interval_count === (term.months === 12 ? 1 : term.months),
  );
}

export function hasPaidPlus(user, now = Date.now()) {
  const b = user?.billing;
  return Boolean(
    b?.paidThrough > now &&
    b?.verified &&
    termForPrice(b.price) &&
    (!process.env.STRIPE_PRODUCT_ID || b.product === process.env.STRIPE_PRODUCT_ID) &&
    /^sk_(test|live)_\w+$/.test(process.env.STRIPE_SECRET_KEY || "") &&
    b.product &&
    b.live === !!process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_"),
  );
}
// Only the access checks use the override. Stripe always owns billing state.
export function tierOverride(user) {
  return user?.role === "student" && user.active && ["free", "plus"].includes(user.tierOverride)
    ? user.tierOverride
    : "auto";
}
export function hasPlus(user, now = Date.now()) {
  const tier = tierOverride(user);
  return tier === "auto" ? hasPaidPlus(user, now) : tier === "plus";
}
export function hasSubscription(user) {
  const b = user?.billing;
  return !!b?.subscription && !["canceled", "incomplete_expired"].includes(b.status);
}
export function hasBillingActivity(user, now = Date.now()) {
  return (
    hasPaidPlus(user, now) ||
    hasSubscription(user) ||
    !!user?.billing?.pending ||
    user?.billing?.lock > now
  );
}
// Editorial access belongs to the CMS. The learner site and its API always
// check the same subscription or manual grant, including during development.
export function permitted(item, user) {
  return item?.access === "free" || (item?.access === "plus" && hasPlus(user));
}
export function paidThrough(invoice, subscription, config = process.env) {
  const item = subscription?.items?.data?.[0];
  const term = termForPrice(item?.price?.id, config);
  if (
    !matchesTerm(item?.price, term, config) ||
    item.quantity !== 1 ||
    subscription.items.data.length !== 1 ||
    invoice.status !== "paid" ||
    invoice.currency !== "eur" ||
    invoice.amount_paid !== term.amount ||
    invoice.customer !== subscription.customer ||
    invoice.parent?.subscription_details?.subscription !== subscription.id ||
    invoice.livemode !== subscription.livemode ||
    invoice.livemode !== config.STRIPE_SECRET_KEY?.startsWith("sk_live_")
  )
    return 0;
  const line = invoice.lines?.data?.find(
    (l) =>
      l.parent?.subscription_item_details?.subscription_item === item.id &&
      !l.parent.subscription_item_details.proration &&
      l.pricing?.price_details?.price === item.price.id &&
      l.amount === term.amount,
  );
  return line?.period?.end ? 1000 * line.period.end : 0;
}
