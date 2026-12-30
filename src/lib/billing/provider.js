import { RequestError } from "../request-error.js";
import { siteOrigin } from "../site-origin.js";
import { matchesTerm } from "./access.js";
import { plusTerms } from "./periods.js";
import { billingMode } from "./config.js";

export const live = () => process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_");
export const accountUrl = () => siteOrigin() + "/mi-cuenta/suscripcion";

export function ensure(ok, message = "No se ha podido verificar la suscripción.") {
  if (!ok) throw new RequestError(message, 409);
}

export async function stripeClient() {
  ensure(billingMode(), "Los pagos aún no están disponibles.");
  const { default: Stripe } = await import(/* webpackIgnore: true */ "stripe");
  return new Stripe(process.env.STRIPE_SECRET_KEY, {
    httpClient: globalThis.__politestTestAdapter?.stripeHttp,
    maxNetworkRetries: 2,
    timeout: 8000,
  });
}

export function checkoutParameters(customer, userId, price, period) {
  const metadata = { politestId: userId };
  return {
    customer,
    mode: "subscription",
    payment_method_types: ["card"],
    locale: "es",
    client_reference_id: userId,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata },
    metadata: { ...metadata, period },
    success_url: accountUrl() + "?pago=pendiente",
    cancel_url: accountUrl() + "?pago=volver",
  };
}

export async function verifyPrices(client) {
  const prices = await Promise.all(
    plusTerms.map(async (term) => {
      const price = await client.prices.retrieve(process.env[term.priceKey]);
      ensure(
        price.active &&
          matchesTerm(price, term) &&
          price.livemode === live() &&
          price.tax_behavior !== "exclusive" &&
          !price.recurring.trial_period_days,
        "Revisa la tarifa de Stripe · " + term.period,
      );
      return price;
    }),
  );
  ensure(new Set(prices.map((p) => p.product)).size === 1, "Las tarifas deben compartir producto.");
  return prices;
}

export function checkPortal(options) {
  const features = options.features;
  ensure(
    options.active &&
      options.livemode === live() &&
      features.subscription_cancel.enabled &&
      features.subscription_cancel.mode === "at_period_end" &&
      features.payment_method_update.enabled &&
      features.invoice_history.enabled &&
      !features.subscription_update?.enabled,
    "Revisa la configuración del portal de facturación.",
  );
  return options.id;
}

export async function portalConfiguration(client) {
  const configurations = client.billingPortal.configurations;
  const pinned = process.env.STRIPE_PORTAL_CONFIGURATION;
  if (pinned) return checkPortal(await configurations.retrieve(pinned));

  // A dedicated configuration leaves the account's default portal untouched.
  const origin = siteOrigin();
  const metadata = { politest_portal: "v1", origin };
  for await (const option of configurations.list({ active: true, limit: 100 })) {
    if (
      option.metadata?.politest_portal === metadata.politest_portal &&
      option.metadata.origin === origin
    )
      return checkPortal(option);
  }
  const created = await configurations.create(
    {
      metadata,
      business_profile: {
        privacy_policy_url: origin + "/privacidad",
        terms_of_service_url: origin + "/condiciones",
      },
      features: {
        customer_update: { enabled: false },
        subscription_update: { enabled: false },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
      },
    },
    { idempotencyKey: "politest-portal-v1-" + origin },
  );
  return checkPortal(created);
}
