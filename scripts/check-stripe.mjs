import { randomUUID } from "node:crypto";
import dotenv from "dotenv";
import Stripe from "stripe";
import { stripeMode, billingEvents } from "../src/lib/billing/config.js";
import { paidThrough } from "../src/lib/billing/access.js";
import { plusTerms } from "../src/lib/billing/periods.js";
import {
  checkoutParameters,
  checkPortal,
  ensure,
  portalConfiguration,
  verifyPrices,
} from "../src/lib/billing/provider.js";
import { portal } from "../src/lib/billing/stripe.js";
import { RequestError } from "../src/lib/request-error.js";
import { siteOrigin } from "../src/lib/site-origin.js";

dotenv.config({ path: [".env.local", ".env"], quiet: true });

async function verifyEndpoint(client, mode) {
  const url = siteOrigin() + "/api/stripe/webhook";
  for await (const endpoint of client.webhookEndpoints.list({ limit: 100 })) {
    if (
      endpoint.url !== url ||
      endpoint.status !== "enabled" ||
      endpoint.livemode !== (mode === "live")
    )
      continue;
    const events = endpoint.enabled_events;
    if (events.includes("*") || billingEvents.every((type) => events.includes(type))) return;
  }
  throw new RequestError("Revisa el endpoint y sus eventos en Stripe · " + url);
}

// Only ever called with a test key. Use a fresh customer for each term so no
// existing subscription, saved card or application database is involved.
async function sandbox(client, term) {
  ensure(stripeMode() === "test");
  const metadata = { politestId: "qa-" + randomUUID() };
  const price = process.env[term.priceKey];
  const customer = await client.customers.create({ metadata, payment_method: "pm_card_visa" });
  ensure(!customer.livemode);
  try {
    const session = await client.checkout.sessions.create(
      checkoutParameters(customer.id, metadata.politestId, price, term.period),
    );
    ensure(!session.livemode && session.status === "open" && session.amount_total === term.amount);
    await client.checkout.sessions.expire(session.id);
    const cards = await client.paymentMethods.list({ customer: customer.id, type: "card" });
    const subscription = await client.subscriptions.create({
      customer: customer.id,
      metadata,
      default_payment_method: cards.data[0].id,
      items: [{ price, quantity: 1 }],
      payment_behavior: "error_if_incomplete",
    });
    const invoice = await client.invoices.retrieve(subscription.latest_invoice);
    ensure(
      paidThrough(invoice, subscription) > Date.now(),
      "No se pudo validar la factura de prueba.",
    );
    const user = {
      _id: metadata.politestId,
      billing: {
        customer: customer.id,
        subscription: subscription.id,
        status: subscription.status,
      },
    };
    await portal(user, false, client);
    await portal(user, true, client);
    const ending = await client.subscriptions.update(subscription.id, {
      cancel_at_period_end: true,
    });
    ensure(ending.cancel_at_period_end);
    console.log("Sandbox OK ·", term.period);
  } finally {
    await client.customers.del(customer.id);
  }
}

async function main() {
  const mode = stripeMode();
  const smoke = process.argv.includes("--sandbox");
  ensure(mode, "Faltan claves o tarifas de Stripe. Revisa docs/STRIPE.md.");
  ensure(!smoke || mode === "test", "El ensayo requiere una clave de prueba.");
  ensure(
    process.env.POLITEST_DISABLE_EXTERNAL !== "1" && process.env.POLITEST_DEMO !== "1",
    "Servicios externos desactivados.",
  );
  if (mode === "live") {
    ensure(
      siteOrigin().startsWith("https://") && process.env.POLITEST_LIVE !== "no",
      "Revisa el dominio y la pausa de ventas.",
    );
  }
  const client = new Stripe(process.env.STRIPE_SECRET_KEY, {
    timeout: 10000,
    maxNetworkRetries: 2,
  });
  await verifyPrices(client);
  console.log("Stripe ·", mode, "· 3 tarifas verificadas");
  const pin = process.env.STRIPE_PORTAL_CONFIGURATION;
  if (pin) checkPortal(await client.billingPortal.configurations.retrieve(pin));
  if (smoke) {
    await portalConfiguration(client);
    for (const term of plusTerms) await sandbox(client, term);
  }
  if (mode === "test" && !siteOrigin().startsWith("https://")) {
    console.log("Entorno local · comprueba la firma mediante Stripe CLI.");
  } else {
    await verifyEndpoint(client, mode);
    console.log("Endpoint y eventos configurados. Comprueba la entrega y la firma en Stripe.");
  }
}

main().catch((error) => {
  console.error(
    error instanceof RequestError
      ? error.message
      : "Stripe · " +
          (error.type || error.name) +
          " · " +
          (error.code || "revisa la configuración"),
  );
  process.exitCode = 1;
});
