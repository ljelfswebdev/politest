import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { testStore } from "./adapter.js";
import { store } from "../src/lib/db.js";
import { paidThrough, hasPlus } from "../src/lib/billing/access.js";
import { billingMode, checkoutEnabled } from "../src/lib/billing/config.js";
import {
  billingEvent,
  checkout,
  reconcile,
  pendingCheckout,
  portal,
} from "../src/lib/billing/stripe.js";
import { start, owned } from "../src/lib/learning/attempts.js";
const now = Math.floor(Date.now() / 1000);
const price = {
  id: "price_test",
  product: "prod_test",
  currency: "eur",
  unit_amount: 499,
  active: true,
  livemode: false,
  recurring: { interval: "month", interval_count: 1 },
};
const sub = {
  id: "sub",
  customer: "cus",
  livemode: false,
  metadata: { politestId: "student" },
  status: "active",
  items: { data: [{ id: "item", price, quantity: 1 }] },
};
const invoice = {
  id: "in_test",
  customer: "cus",
  status: "paid",
  livemode: false,
  amount_paid: price.unit_amount,
  currency: "eur",
  parent: { subscription_details: { subscription: "sub" } },
  lines: {
    data: [
      {
        amount: price.unit_amount,
        parent: { subscription_item_details: { subscription_item: "item", proration: false } },
        pricing: { price_details: { price: "price_test" } },
        period: { end: now + 86400 },
      },
    ],
  },
};
let user, client;
beforeEach(async () => {
  globalThis.__politestTestAdapter = testStore();
  Object.assign(process.env, {
    STRIPE_PRICE_ID: price.id,
    STRIPE_QUARTERLY_PRICE_ID: "price_quarter",
    STRIPE_ANNUAL_PRICE_ID: "price_year",
    STRIPE_PRODUCT_ID: price.product,
    STRIPE_SECRET_KEY: "sk_test_fixture",
    SMTP_URL: "",
  });
  user = await store().save("users", {
    _id: "student",
    email: "customer@example.test",
    verifiedAt: 1,
    active: true,
    role: "student",
    billing: { customer: "cus" },
  });
  client = {
    prices: {
      retrieve: async (id) => {
        if (id === price.id) return price;
        const annual = id === "price_year";
        return {
          ...price,
          id,
          unit_amount: annual ? 3999 : 1299,
          recurring: { interval: annual ? "year" : "month", interval_count: annual ? 1 : 3 },
        };
      },
    },
    billingPortal: {
      configurations: {
        list: () => [],
        create: async (body) => ({ ...body, id: "bpc_test", active: true, livemode: false }),
      },
    },
    customers: { retrieve: async () => ({ id: "cus", metadata: sub.metadata, livemode: false }) },
    checkout: {
      sessions: {
        list: async () => ({ data: [] }),
        create: async (payload) => {
          assert.deepEqual(payload.line_items, [{ price: price.id, quantity: 1 }]);
          assert.equal(payload.mode, "subscription");
          return {
            ...payload,
            status: "open",
            id: "cs",
            url: "https://checkout.stripe.com/test",
            livemode: false,
          };
        },
        retrieve: async () => ({
          mode: "subscription",
          client_reference_id: "student",
          status: "complete",
          livemode: false,
          currency: "eur",
          customer: "cus",
          subscription: "sub",
        }),
      },
    },
    subscriptions: { list: async () => ({ data: [] }), retrieve: async () => sub },
    invoices: { list: async () => ({ data: [invoice] }) },
  };
});
test("only a paid recurring line with the exact product, price, mode, currency and amount counts", () => {
  assert.equal(paidThrough(invoice, sub), (now + 86400) * 1000);
  for (const patch of [
    { status: "open" },
    { amount_paid: 0 },
    { currency: "usd" },
    { customer: "other" },
    { livemode: true },
    { lines: { data: [] } },
  ])
    assert.equal(paidThrough({ ...invoice, ...patch }, sub), 0);
  assert.equal(paidThrough(invoice, sub, { ...process.env, STRIPE_PRICE_ID: "wrong" }), 0);
  assert.equal(paidThrough(invoice, sub, { ...process.env, STRIPE_PRODUCT_ID: "wrong" }), 0);
});
for (const [period, id, amount, interval, count] of [
  ["quarterly", "price_quarter", 1299, "month", 3],
  ["annual", "price_year", 3999, "year", 1],
]) {
  test(
    period + " checkout and renewal require the correct price, amount and interval",
    async () => {
      const site = await store().get("site", "main");
      Object.assign(site.fields.pricing, { quarterlyPrice: "12,99 €", annualPrice: "39,99 €" });
      await store().save("site", site, site.v);
      const selected = {
        ...price,
        id,
        unit_amount: amount,
        recurring: { interval, interval_count: count },
      };
      const subscription = structuredClone(sub);
      subscription.items.data[0].price = selected;
      const paid = structuredClone(invoice);
      paid.amount_paid = amount;
      paid.lines.data[0].amount = amount;
      paid.lines.data[0].pricing.price_details.price = id;
      assert.equal(paidThrough(paid, subscription), (now + 86400) * 1000);
      assert.equal(paidThrough({ ...paid, amount_paid: 499 }, subscription), 0);
      const valid = client.prices.retrieve;
      client.prices.retrieve = async (key) => (key === id ? price : valid(key));
      await assert.rejects(checkout(user, client, period), { status: 409 });
      client.prices.retrieve = async (key) =>
        key === id ? { ...selected, recurring: price.recurring } : valid(key);
      await assert.rejects(checkout(user, client, period), { status: 409 });
      client.prices.retrieve = valid;
      client.checkout.sessions.create = async (payload) => {
        assert.deepEqual(payload.line_items, [{ price: id, quantity: 1 }]);
        return {
          ...payload,
          status: "open",
          id: "cs",
          url: "https://checkout.stripe.com/test",
          livemode: false,
        };
      };
      client.subscriptions.retrieve = async () => subscription;
      client.invoices.list = async () => ({ data: [paid] });
      await checkout(user, client, period);
      const active = await reconcile(await store().get("users", user._id), client);
      assert.equal(active.billing.price, id);
      assert.ok(hasPlus(active));
    },
  );
}

test("checkout rejects unknown periods and mismatches with the displayed price", async () => {
  await assert.rejects(checkout(user, client, "weekly"), { status: 409 });
  const site = await store().get("site", "main");
  site.fields.pricing.monthlyPrice = "6,99 €";
  await store().save("site", site, site.v);
  await assert.rejects(checkout(user, client), { status: 409 });
});

test("verified accounts only, concurrent checkout, no access on redirect, event replay, cancellation and expiry", async () => {
  await assert.rejects(checkout({ ...user, verifiedAt: null }, client));
  const starts = await Promise.allSettled([checkout(user, client), checkout(user, client)]);
  assert.equal(starts.filter((r) => r.status === "fulfilled").length, 1);
  const get = () => store().get("users", "student");
  assert.equal(hasPlus(await get()), false);
  const event = {
    id: "evt_test",
    livemode: false,
    type: "invoice.paid",
    data: { object: invoice },
  };
  await billingEvent(event, client);
  const active = await get();
  assert.ok(hasPlus(active));
  await billingEvent(event, client);
  assert.equal((await get()).v, active.v);
  client.subscriptions.retrieve = async () => ({ ...sub, cancel_at_period_end: true });
  client.invoices.list = async () => ({ data: [] });
  const ending = await reconcile(active, client);
  assert.ok(ending.billing.ending);
  assert.ok(hasPlus(ending));
  assert.equal(hasPlus(ending, ending.billing.paidThrough), false);
  await assert.rejects(checkout(ending, client));
  const a = await start({ mode: "lesson", stage: "easy", topic: "g04" }, active._id, active);
  const paper = await start(
    { mode: "paper", slug: "cambridge-oral-01", timed: true },
    active._id,
    active,
  );
  await assert.rejects(owned(a.id, active._id, user), { status: 403 });
  await assert.rejects(owned(paper.id, active._id, user), { status: 403 });
});
test("tampered customer reference and mismatched mode never grant access", async () => {
  client.customers.retrieve = async () => ({
    id: "cus",
    metadata: { politestId: "other" },
    livemode: false,
  });
  await assert.rejects(reconcile(user, client));
  await assert.rejects(billingEvent({ id: "bogus", livemode: true }, client));
});

test("complete keys and three distinct prices activate only in the right deployment", () => {
  const production = {
    NETLIFY: "true",
    CONTEXT: "production",
    NEXT_PUBLIC_SITE_URL: "https://site.example",
    STRIPE_SECRET_KEY: "sk_live_example",
    STRIPE_WEBHOOK_SECRET: "whsec_example",
    STRIPE_PRICE_ID: "price_one",
    STRIPE_QUARTERLY_PRICE_ID: "price_three",
    STRIPE_ANNUAL_PRICE_ID: "price_year",
  };
  assert.equal(billingMode(production), "live");
  assert.equal(checkoutEnabled(production), true);
  assert.equal(checkoutEnabled({ ...production, POLITEST_LIVE: "no" }), false);
  for (const overrides of [
    { CONTEXT: "deploy-preview" },
    { NETLIFY: "false" },
    { NEXT_PUBLIC_SITE_URL: "http://localhost" },
    { STRIPE_PRICE_ID: "price_year" },
    { STRIPE_WEBHOOK_SECRET: "" },
    { STRIPE_SECRET_KEY: "sk_test_example" },
    { POLITEST_DEMO: "1" },
    { POLITEST_DISABLE_EXTERNAL: "1" },
  ])
    assert.equal(billingMode({ ...production, ...overrides }), null);
  assert.equal(
    billingMode({ ...production, STRIPE_SECRET_KEY: "sk_test_example", CONTEXT: "deploy-preview" }),
    "test",
  );
});

test("prices must be active, fixed and for one product even without a product ID", async () => {
  delete process.env.STRIPE_PRODUCT_ID;
  const retrieve = client.prices.retrieve;
  for (const patch of [
    { active: false },
    { product: "prod_wrong" },
    { tax_behavior: "exclusive" },
    { billing_scheme: "tiered" },
    { recurring: { ...price.recurring, usage_type: "metered" } },
    { livemode: true },
  ]) {
    client.prices.retrieve = async (id) =>
      id === price.id ? { ...price, ...patch } : retrieve(id);
    await assert.rejects(checkout(user, client), { status: 409 });
  }
  client.prices.retrieve = retrieve;
  await checkout(user, client);
  client.invoices.list = async () => ({ data: [] });
  const waiting = await reconcile(await store().get("users", user._id), client);
  assert.equal(hasPlus(waiting), false);
  assert.equal(waiting.billing.pending, null);
  await assert.rejects(checkout(waiting, client));
  client.invoices.list = async () => ({ data: [invoice] });
  const active = await reconcile(waiting, client);
  assert.equal(hasPlus(active), true);
  assert.equal(active.billing.product, price.product);
});

test("manual accounts and staff cannot buy, failed requests release locks and resume safely", async () => {
  for (const attrs of [
    { role: "admin" },
    { active: false },
    { tierOverride: "free" },
    { tierOverride: "plus" },
  ]) {
    await assert.rejects(checkout({ ...user, ...attrs }, client));
  }
  const sessions = client.checkout.sessions;
  const keys = [];
  sessions.create = async (input, opts) => {
    keys.push(opts.idempotencyKey);
    if (keys.length === 1) throw Error("timeout");
    return {
      ...input,
      id: "cs",
      livemode: false,
      status: "open",
      url: "https://checkout.stripe.com/test",
    };
  };
  await assert.rejects(checkout(user, client), /timeout/);
  const fresh = () => store().get("users", user._id);
  await checkout(await fresh(), client);
  assert.equal(keys[0], keys[1]);
  const session = {
    ...(await sessions.retrieve()),
    id: "cs",
    status: "open",
    url: "https://checkout.stripe.com/test",
  };
  sessions.retrieve = async () => session;
  assert.equal((await pendingCheckout(await fresh(), false, client)).url, session.url);
  session.url = "https://untrusted.example";
  await assert.rejects(pendingCheckout(await fresh(), false, client));
  session.customer = "foreign";
  await assert.rejects(pendingCheckout(await fresh(), true, client));
  session.customer = "cus";
  sessions.expire = async () => {
    session.status = "expired";
  };
  await pendingCheckout(await fresh(), true, client);
  assert.equal((await fresh()).billing.pending, null);
});

test("portal rejects an unsafe cancellation policy or an off-site redirect", async () => {
  const account = { ...user, billing: { customer: "cus", subscription: "sub", status: "active" } };
  client.billingPortal.sessions = { create: async () => ({ url: "https://other.example" }) };
  await assert.rejects(portal(account, true, client), { status: 409 });
  client.billingPortal.configurations.create = async ({ features }) => ({
    active: true,
    livemode: false,
    features: { ...features, subscription_cancel: { enabled: true, mode: "immediately" } },
  });
  await assert.rejects(portal(account, true, client), /portal/);
});

test("a simultaneous webhook, profile edit and return from Checkout preserve the paid period", async () => {
  await checkout(user, client);
  const pending = await store().get("users", user._id);
  const edited = await store().save("users", { ...pending, name: "Edited" }, pending.v);
  const [synced, returned] = await Promise.all([
    reconcile(pending, client),
    reconcile(edited, client),
  ]);
  assert.ok(hasPlus(synced) && hasPlus(returned));
  assert.equal(synced.name, "Edited");
  assert.equal(returned.billing.pending, null);
  const current = await store().get("users", user._id);
  assert.equal(current.v, edited.v + 1);
  assert.equal((await reconcile(current, client)).v, current.v);
});

test("failed webhook delivery retries, out-of-order updates, refunds and disputes", async () => {
  await checkout(user, client);
  const db = store();
  const event = {
    id: "evt_retry",
    type: "invoice.paid",
    livemode: false,
    data: { object: invoice },
  };
  const retrieve = client.invoices.list;
  client.invoices.list = async () => {
    throw Error("temporary outage");
  };
  await assert.rejects(billingEvent(event, client), /temporary outage/);
  assert.equal((await db.get("events", event.id)).status, "failed");
  assert.equal(hasPlus(await db.get("users", user._id)), false);
  client.invoices.list = retrieve;
  await billingEvent(event, client);
  assert.equal((await db.get("events", event.id)).status, "done");
  assert.equal(hasPlus(await db.get("users", user._id)), true);
  await billingEvent({ ...event, id: "evt_old", type: "invoice.payment_failed" }, client);
  assert.equal(await db.get("notifications", invoice.id), null);
  client.charges = { retrieve: async () => ({ customer: "cus" }) };
  for (const type of ["charge.refunded", "charge.dispute.created", "charge.dispute.closed"]) {
    const id = "evt_" + type;
    await billingEvent(
      { id, type, livemode: false, data: { object: { charge: "ch_qa" } } },
      client,
    );
    assert.equal((await db.get("events", id)).requiresReview, true);
  }
  assert.ok(hasPlus(await db.get("users", user._id)));
});

test("a canceled and expired purchase can be replaced without inheriting the old invoice", async () => {
  const former = await store().save(
    "users",
    {
      ...user,
      billing: {
        ...user.billing,
        subscription: "sub_old",
        status: "canceled",
        verified: true,
        price: price.id,
        live: false,
        product: price.product,
        paidThrough: Date.now() - 1000,
        ending: true,
      },
    },
    user.v,
  );
  await checkout(former, client);
  client.invoices.list = async () => ({
    data: [{ ...invoice, parent: { subscription_details: { subscription: "sub_old" } } }],
  });
  const waiting = await reconcile(await store().get("users", user._id), client);
  assert.equal(waiting.billing.subscription, "sub");
  assert.equal(waiting.billing.paidThrough, 0);
  assert.equal(hasPlus(waiting), false);
});
