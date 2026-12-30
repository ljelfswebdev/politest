import { alertOwner } from "../security-events.js";
import { randomUUID } from "node:crypto";
import { store, update } from "../db.js";
import { mail } from "../mail.js";
import { requireUser } from "../require-user.js";
import { fmt, monthlyPrice } from "../learning/constants.js";
import { siteFields } from "../admin/site.js";
import { cents, plusTerms } from "./periods.js";
import {
  matchesTerm,
  termForPrice,
  paidThrough,
  hasPaidPlus,
  tierOverride,
  hasSubscription,
} from "./access.js";
import { billingEvents } from "./config.js";
import {
  accountUrl as url,
  checkoutParameters,
  ensure,
  live,
  portalConfiguration,
  stripeClient,
  verifyPrices,
} from "./provider.js";
export { stripeClient };

function stripeUrl(value, host) {
  const url = URL.canParse(value) && new URL(value);
  ensure(url && url.origin === "https://" + host && !url.username && !url.password);
  return url.href;
}

function customerOk(u, c) {
  ensure(
    !c.deleted &&
      c.metadata?.politestId === u._id &&
      u.billing?.customer === c.id &&
      c.livemode === live(),
  );
}

function canBuy(user) {
  requireUser(user);
  ensure(
    user.active && user.role === "student" && user.verifiedAt,
    "Verifica tu cuenta de alumno antes de contratar Plus.",
  );
  ensure(
    tierOverride(user) === "auto",
    "El equipo gestiona tu acceso. No necesitas iniciar un pago.",
  );
  ensure(
    !hasPaidPlus(user) &&
      !hasSubscription(user) &&
      !user.billing?.pending &&
      !(user.billing?.lock > Date.now()),
    "Ya hay una suscripción o un pago en curso.",
  );
}

export async function checkout(user, stripe, period = "monthly") {
  canBuy(user);
  const term = plusTerms.find((item) => item.period === period);
  ensure(term && process.env[term.priceKey]);
  const { pricing } = await siteFields();
  const displayed = period === "monthly" ? monthlyPrice(pricing) : pricing[period + "Price"];
  ensure(cents(displayed) === term.amount);
  const client = stripe || (await stripeClient());
  const prices = await verifyPrices(client);
  const price = prices[plusTerms.indexOf(term)];
  await portalConfiguration(client);
  const attempt = randomUUID();
  let u = await update("users", user._id, (v) => {
    canBuy(v);
    const b = v.billing || {};
    return {
      ...v,
      billing: {
        ...b,
        lock: Date.now() + 90000,
        attempt,
        checkoutKey: b.checkoutKey || randomUUID(),
      },
    };
  });
  const metadata = { politestId: u._id };
  try {
    let id = u.billing.customer;
    if (!id) {
      const customer = await client.customers.create(
        { email: u.email, metadata },
        { idempotencyKey: "politest-user-" + u._id },
      );
      id = customer.id;
      u = await update("users", u._id, (v) => {
        ensure(v.billing.attempt === attempt);
        return { ...v, billing: { ...v.billing, customer: id } };
      });
    }
    customerOk(u, await client.customers.retrieve(id));
    const subs = await client.subscriptions.list({ customer: id, status: "all", limit: 100 });
    ensure(
      !subs.has_more &&
        !subs.data.some((s) => !["canceled", "incomplete_expired"].includes(s.status)),
      "Ya tienes una suscripción pendiente o activa.",
    );
    // A timeout can leave a hosted checkout open before its ID is stored.
    const sessions = await client.checkout.sessions.list({
      customer: id,
      status: "open",
      limit: 1,
    });
    const existing = sessions.data[0];
    const session =
      existing ||
      (await client.checkout.sessions.create(checkoutParameters(id, u._id, price.id, period), {
        idempotencyKey: "politest-" + u.billing.checkoutKey,
      }));
    checkSession(u, session);
    ensure(session.status === "open");
    const destination = stripeUrl(session.url, "checkout.stripe.com");
    await update("users", u._id, (v) => {
      ensure(v.billing.attempt === attempt);
      return { ...v, billing: { ...v.billing, lock: 0, attempt: null, pending: session.id } };
    });
    if (existing) return { next: "/mi-cuenta/suscripcion" };
    return { url: destination };
  } catch (error) {
    await update("users", u._id, (v) => {
      if (v.billing.attempt !== attempt) return;
      return { ...v, billing: { ...v.billing, lock: 0, attempt: null } };
    });
    throw error;
  }
}

function checkSession(user, session) {
  ensure(
    session.customer === user.billing.customer &&
      session.client_reference_id === user._id &&
      session.mode === "subscription" &&
      session.livemode === live(),
  );
}

export async function pendingCheckout(user, abandon, client) {
  const b = user.billing;
  ensure(b?.pending && b.customer);
  customerOk(user, await client.customers.retrieve(b.customer));
  const session = await client.checkout.sessions.retrieve(b.pending);
  checkSession(user, session);
  if (session.status === "open") {
    if (!abandon) {
      ensure(tierOverride(user) === "auto" && !hasPaidPlus(user) && !hasSubscription(user));
      return { url: stripeUrl(session.url, "checkout.stripe.com") };
    }
    await client.checkout.sessions.expire(b.pending);
  }
  await reconcile(user, client);
  return { next: "/mi-cuenta/suscripcion" };
}
export async function portal(user, cancel, stripe) {
  requireUser(user);
  const b = user.billing;
  ensure(b?.customer && b.subscription);
  const client = stripe || (await stripeClient());
  customerOk(user, await client.customers.retrieve(b.customer));
  if (cancel) ensure(hasSubscription(user) && !b.ending);
  const configuration = await portalConfiguration(client);
  const session = await client.billingPortal.sessions.create({
    customer: b.customer,
    configuration,
    return_url: url() + "?pago=portal",
    locale: "es",
    ...(cancel
      ? {
          flow_data: {
            type: "subscription_cancel",
            subscription_cancel: { subscription: b.subscription },
          },
        }
      : {}),
  });
  return { url: stripeUrl(session.url, "billing.stripe.com") };
}
export async function reconcile(user, client) {
  // Webhooks, the return from Checkout and the scheduled job can overlap.
  // Re-read both records on a version conflict so an older response cannot
  // overwrite a newer payment or a concurrent edit to the account.
  for (let retry = 0; ; retry++) {
    try {
      return await syncSubscription(user, client);
    } catch (error) {
      if (error.status !== 409 || retry >= 2) throw error;
      const current = await store().get("users", user._id);
      if (!current || current.v === user.v || current.billing?.customer !== user.billing?.customer)
        throw error;
      user = current;
    }
  }
}

async function syncSubscription(user, client) {
  const b = user.billing;
  if (!b?.customer) return user;
  customerOk(user, await client.customers.retrieve(b.customer));
  let id = b.subscription,
    pending = b.pending;
  if (pending) {
    const session = await client.checkout.sessions.retrieve(pending);
    checkSession(user, session);
    if (session.status === "expired") pending = null;
    if (session.status === "complete") {
      ensure(session.subscription && session.currency === "eur");
      id = session.subscription;
      pending = null;
    }
  }
  if (!id) {
    if (pending === b.pending) {
      const current = await store().get("users", user._id);
      ensure(current?.v === user.v);
      return user;
    }
    return store().save(
      "users",
      { ...user, billing: { ...b, pending, checkoutKey: null } },
      user.v,
    );
  }
  const s = await client.subscriptions.retrieve(id);
  ensure(s.customer === b.customer && s.metadata?.politestId === user._id && s.livemode === live());
  const invoices = await client.invoices.list({
    subscription: id,
    customer: b.customer,
    status: "paid",
    limit: 5,
  });
  const through = Math.max(0, ...invoices.data.map((i) => paidThrough(i, s)));
  const item = s.items?.data?.[0];
  const priceId = item?.price?.id;
  const samePlan =
    b.subscription === s.id &&
    b.live === s.livemode &&
    b.product === item?.price?.product &&
    b.price === priceId &&
    matchesTerm(item?.price, termForPrice(priceId)) &&
    s.items.data.length === 1 &&
    item.quantity === 1;
  const verified = through > 0;
  const billing = {
    ...b,
    pending,
    checkoutKey: pending || b.attempt ? b.checkoutKey : null,
    subscription: s.id,
    status: s.status,
    price: priceId,
    product: item?.price?.product,
    live: s.livemode,
    verified: verified || (samePlan && b.verified),
    paidThrough: Math.max(samePlan ? b.paidThrough || 0 : 0, through),
    ending: s.cancel_at_period_end || s.status === "canceled",
    checked: Date.now(),
  };

  if (Object.keys(billing).every((key) => key === "checked" || billing[key] === b[key])) {
    const current = await store().get("users", user._id);
    ensure(current?.v === user.v);
    return user;
  }
  const updated = await store().save("users", { ...user, billing }, user.v);
  if (!b.ending && billing.ending && billing.paidThrough)
    await mail(
      user.email,
      "Cancelación confirmada",
      "Has cancelado la renovación. Acceso hasta el " + fmt(billing.paidThrough, user.zone) + ".",
    ).catch(() => false);
  return updated;
}
export async function billingEvent(event, client) {
  ensure(event.livemode === live());
  const db = store();
  let row = await db.get("events", event.id);
  if (row?.status === "done") return;
  if (!row)
    row = await db.save("events", {
      _id: event.id,
      created: Date.now(),
      type: event.type,
      status: "received",
    });
  const obj = event.data.object;
  try {
    if (billingEvents.includes(event.type)) {
      const customer =
        obj.customer ||
        (/dispute/.test(event.type) && obj.charge
          ? (await client.charges.retrieve(obj.charge)).customer
          : null);
      const [u] = customer ? await db.list("users", { "billing.customer": customer }) : [];
      if (u) {
        const current = await reconcile(u, client);
        if (
          event.type === "invoice.payment_failed" &&
          current.billing.subscription &&
          obj.parent?.subscription_details?.subscription === current.billing.subscription &&
          ["past_due", "unpaid", "incomplete"].includes(current.billing.status) &&
          !(await db.get("notifications", obj.id))
        ) {
          await mail(
            u.email,
            "No se pudo renovar Plus",
            "Revisa el método de pago en " +
              url() +
              ". El acceso se mantiene hasta el fin del periodo pagado.",
          );
          await db.save("notifications", { _id: obj.id, created: Date.now() });
        }
      }
      if (event.type.startsWith("charge.")) {
        row.requiresReview = true;
        await alertOwner("stripe_charge_review");
      }
    }
    await db.save("events", { ...row, status: "done" }, row.v);
  } catch (e) {
    await db.save("events", { ...row, status: "failed" }, row.v);
    throw e;
  }
}
