import Stripe from "stripe";
import assert from "node:assert/strict";

export const stripeEnv = {
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  STRIPE_PRICE_ID: "price_fixture",
  STRIPE_QUARTERLY_PRICE_ID: "price_quarter",
  STRIPE_ANNUAL_PRICE_ID: "price_year",
  STRIPE_PRODUCT_ID: "",
  STRIPE_PORTAL_CONFIGURATION: "",
};

export function stripeFixture() {
  const prices = [
    ["price_fixture", 499, "month", 1],
    ["price_quarter", 1299, "month", 3],
    ["price_year", 3999, "year", 1],
  ].map(([id, unit_amount, interval, interval_count]) => ({
    id,
    unit_amount,
    product: "prod_fixture",
    active: true,
    livemode: false,
    currency: "eur",
    recurring: { interval, interval_count, usage_type: "licensed" },
  }));
  const state = { sessions: [], invoices: [], portals: [], configurations: [] };
  const list = (data) => ({ object: "list", data, has_more: false });
  function respond(path, method, body) {
    if (path.startsWith("/prices/")) return prices.find((p) => path === "/prices/" + p.id);
    if (path === "/billing_portal/configurations") {
      if (method === "GET") return list(state.configurations);
      const enabled = (key) => body.get("features[" + key + "][enabled]") === "true";
      const option = {
        id: "bpc_test",
        active: true,
        livemode: false,
        metadata: {
          politest_portal: body.get("metadata[politest_portal]"),
          origin: body.get("metadata[origin]"),
        },
        features: {
          subscription_cancel: {
            enabled: enabled("subscription_cancel"),
            mode: body.get("features[subscription_cancel][mode]"),
          },
          subscription_update: { enabled: enabled("subscription_update") },
          payment_method_update: { enabled: enabled("payment_method_update") },
          invoice_history: { enabled: enabled("invoice_history") },
        },
      };
      state.configurations.push(option);
      return option;
    }
    if (path === "/customers") {
      state.customer = {
        id: "cus_test",
        livemode: false,
        metadata: { politestId: body.get("metadata[politestId]") },
      };
      return state.customer;
    }
    if (path === "/customers/cus_test") return state.customer;
    if (path === "/subscriptions") return list(state.subscription ? [state.subscription] : []);
    if (path === "/subscriptions/sub_test") return state.subscription;
    if (path === "/invoices") return list(state.invoices);
    if (path === "/billing_portal/sessions") {
      state.portals.push(Object.fromEntries(body));
      return { url: "https://billing.stripe.com/p/session/test" };
    }
    if (path === "/checkout/sessions") {
      if (method === "GET")
        return list(state.sessions.filter((session) => session.status === "open"));
      const session = {
        id: "cs_" + state.sessions.length,
        livemode: false,
        status: "open",
        currency: "eur",
        mode: body.get("mode"),
        customer: body.get("customer"),
        client_reference_id: body.get("client_reference_id"),
        url: "https://checkout.stripe.com/c/pay/test",
      };
      state.sessions.push(session);
      state.checkout = Object.fromEntries(body);
      return session;
    }
    const session = state.sessions.at(-1);
    if (path === "/checkout/sessions/" + session?.id + "/expire") session.status = "expired";
    if (path.startsWith("/checkout/sessions/" + session?.id)) return session;
    throw Error("Unexpected Stripe request " + path);
  }
  state.http = Stripe.createFetchHttpClient(async (url, init) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.hostname, "api.stripe.com");
    const response = respond(
      endpoint.pathname.slice(3),
      init.method,
      new URLSearchParams(init.body),
    );
    assert.ok(response, endpoint.pathname);
    return Response.json(response);
  });
  state.complete = () => {
    const session = state.sessions.at(-1);
    const price = prices.find((p) => p.id === state.checkout["line_items[0][price]"]);
    session.status = "complete";
    session.subscription = "sub_test";
    state.subscription = {
      id: "sub_test",
      customer: session.customer,
      livemode: false,
      status: "active",
      metadata: { politestId: state.checkout["subscription_data[metadata][politestId]"] },
      items: { data: [{ id: "si_test", price, quantity: 1 }] },
    };
  };
  state.pay = (end) => {
    const price = state.subscription.items.data[0].price;
    const invoice = {
      id: "in_" + state.invoices.length,
      customer: state.customer.id,
      status: "paid",
      livemode: false,
      amount_paid: price.unit_amount,
      currency: "eur",
      parent: { subscription_details: { subscription: "sub_test" } },
      lines: {
        data: [
          {
            amount: price.unit_amount,
            parent: {
              subscription_item_details: { subscription_item: "si_test", proration: false },
            },
            pricing: { price_details: { price: price.id } },
            period: { end },
          },
        ],
      },
    };
    state.invoices.unshift(invoice);
    return invoice;
  };
  return state;
}

export async function checkStripeRoutes({ visit, api, db, user, annual }) {
  const before = Object.fromEntries(Object.keys(stripeEnv).map((key) => [key, process.env[key]]));
  const fixture = stripeFixture();
  Object.assign(process.env, stripeEnv);
  db.stripeHttp = fixture.http;
  const current = () => db.get("users", user._id);
  const account = "/mi-cuenta/suscripcion";
  const call = (action, input = {}) => api("billing/" + action, input);
  const send = (
    event,
    signature = Stripe.webhooks.generateTestHeaderString({
      payload: JSON.stringify(event),
      secret: stripeEnv.STRIPE_WEBHOOK_SECRET,
    }),
  ) => visit("/api/stripe/webhook", event, "POST", { "stripe-signature": signature });
  try {
    const offer = (await visit(account)).body;
    assert.ok(offer.includes("Contratar por"));
    assert.ok(!offer.includes("sk_test_fixture") && !offer.includes("whsec_fixture"));
    const initial = await call("checkout", { period: "monthly" });
    assert.equal(initial.url, fixture.sessions[0].url);
    assert.equal((await visit("/api/billing/checkout", {})).status, 409);
    assert.deepEqual(await call("status"), { active: false, pending: true });
    assert.equal((await call("resume")).url, initial.url);
    await call("abandon");
    assert.equal(fixture.sessions[0].status, "expired");
    assert.equal((await current()).billing.pending, null);
    if (annual) {
      await call("checkout", { period: "quarterly" });
      assert.equal(fixture.checkout["line_items[0][price]"], "price_quarter");
      await call("abandon");
    }
    await call("checkout", { period: annual ? "annual" : "monthly" });
    assert.equal(fixture.checkout["line_items[0][price]"], annual ? "price_year" : "price_fixture");
    assert.equal(
      fixture.checkout.success_url,
      "http://localhost:3000" + account + "?pago=pendiente",
    );
    fixture.complete();
    assert.equal((await call("status")).active, false);
    const end = Math.floor(Date.now() / 1000) + 86400;
    const paid = fixture.pay(end);
    const event = { id: "evt_paid", type: "invoice.paid", livemode: false, data: { object: paid } };
    assert.equal((await send(event, "invalid")).status, 400);
    const stale = Stripe.webhooks.generateTestHeaderString({
      payload: JSON.stringify(event),
      secret: stripeEnv.STRIPE_WEBHOOK_SECRET,
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    assert.equal((await send(event, stale)).status, 400);
    const differentPayload = Stripe.webhooks.generateTestHeaderString({
      payload: JSON.stringify({ ...event, id: "evt_other" }),
      secret: stripeEnv.STRIPE_WEBHOOK_SECRET,
    });
    assert.equal((await send(event, differentPayload)).status, 400);
    assert.equal(await db.get("events", event.id), null);
    assert.equal((await send(event)).status, 200);
    const active = await current();
    assert.equal(active.billing.paidThrough, end * 1000);
    assert.equal((await send(event)).status, 200);
    assert.equal((await current()).v, active.v);
    assert.equal((await call("status")).active, true);
    assert.ok((await visit(account)).body.includes("Cancelar renovación"));
    await call("portal");
    await call("portal", { cancel: true });
    assert.equal(fixture.configurations.length, 1);
    assert.equal(fixture.portals[1]["flow_data[subscription_cancel][subscription]"], "sub_test");
    assert.equal(fixture.portals[0].customer, "cus_test");
    fixture.subscription.status = "past_due";
    const failure = {
      ...event,
      id: "evt_failed",
      type: "invoice.payment_failed",
      data: { object: { ...paid, id: "in_failed", status: "open" } },
    };
    assert.equal((await send(failure)).status, 200);
    assert.equal((await current()).billing.paidThrough, end * 1000);
    assert.ok(await db.get("notifications", "in_failed"));
    fixture.subscription.status = "active";
    const renewal = { ...event, id: "evt_renew", data: { object: fixture.pay(end + 86400) } };
    assert.equal((await send(renewal)).status, 200);
    assert.equal((await current()).billing.paidThrough, (end + 86400) * 1000);
    fixture.subscription.cancel_at_period_end = true;
    await call("status");
    assert.equal((await current()).billing.ending, true);
    assert.ok((await visit(account)).body.includes("Renovación cancelada"));
    console.log("Stripe SDK · checkout, signed webhook, replay, renewal, recovery and portal OK");
  } finally {
    delete db.stripeHttp;
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  return db.save("users", user, (await current()).v);
}
