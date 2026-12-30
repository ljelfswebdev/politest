# ClaveGC Plus on Netlify

## Five Stripe values

Create one active Plus product with three fixed, recurring EUR prices in the same Stripe account and mode. Set the **total** charged per period. Use one unit, inclusive pricing, no trial and no metering. Keep these values in Netlify's server environment, including the background function. Keep live secrets out of previews and source control.

| Netlify variable            | Value                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`         | The account's secret API key, `sk_test_…` in the sandbox or `sk_live_…` in production |
| `STRIPE_WEBHOOK_SECRET`     | Signing secret `whsec_…` for the destination below                                    |
| `STRIPE_PRICE_ID`           | `price_…` for €4.99 every month                                                       |
| `STRIPE_QUARTERLY_PRICE_ID` | `price_…` for €12.99 every **3 months**                                               |
| `STRIPE_ANNUAL_PRICE_ID`    | `price_…` for €39.99 every **year**                                                   |

The app uses [hosted Checkout](https://docs.stripe.com/billing/subscriptions/checkout) for card payments. It derives the product from the prices and provisions a [dedicated customer portal configuration](https://docs.stripe.com/api/customer_portal/configurations/create) on first use. Leave `STRIPE_PRODUCT_ID` and `STRIPE_PORTAL_CONFIGURATION` unset unless intentionally pinning existing resources. No publishable key is needed. Use Stripe's standard Checkout and portal hostnames.

## Set up the signing key

In [Stripe Workbench](https://docs.stripe.com/webhooks), create a webhook destination for your own account with snapshot events. Enter the final HTTPS origin from `NEXT_PUBLIC_SITE_URL` followed by `/api/stripe/webhook`. Use the canonical hostname directly. For a preview, use its exact HTTPS deployment URL and sandbox resources. Subscribe to the following events and copy the destination's signing secret into the environment for that deployment.

```text
checkout.session.completed
checkout.session.expired
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
invoice.paid
invoice.payment_failed
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
charge.refunded
charge.dispute.created
charge.dispute.updated
charge.dispute.closed
```

## Rehearse before launch

Use a separate preview database and a verified test learner in Automatic mode. Production rejects sandbox billing. Local development and previews reject live billing. For localhost, use [Stripe CLI forwarding](https://docs.stripe.com/webhooks#test-webhook) to the local webhook route and the listener's own signing secret. The demo disables external traffic.

1. In a secure terminal with the sandbox variables, run `npm run check:stripe -- --sandbox`. This explicitly creates temporary Stripe test customers, expires a Checkout Session for each plan, pays a separate test subscription using [Stripe's test payment method](https://docs.stripe.com/testing), validates the resulting invoice, creates portal sessions and schedules cancellation. It deletes each temporary customer in a cleanup step. The portal configuration and sandbox history remain. No application database is used.
2. Open **Precios → Ver plan Plus** on the preview. Test all three terms with Stripe's [sandbox cards](https://docs.stripe.com/testing). Check an authentication challenge, a declined card and returning without paying. Resume or discard the pending checkout. Finish a purchase, confirm access to a Plus exercise and check that the portal shows the invoice and payment method.
3. Confirm signed deliveries return HTTP 200 in Workbench. Resend a paid invoice event. Verify the access date stays unchanged. Cancel renewal in the portal, return to the account and verify the learner retains access to the paid date. Check cancellation and renewal-failure emails with a controlled inbox.

## Enable production

- Check **Admin → Pages** before enabling sales. The reviewed FAQ and terms still describe invitation access and say no payments are taken. Publish accurate subscription, renewal, cancellation, privacy and support information. Check the three prices and remove any obsolete invitations or links to the waiting list. Confirm Stripe account activation and the intended tax and invoicing settings.
- Use the five live values above with the production HTTPS domain. Omit the old `POLITEST_LIVE=no` entry when moving settings from development. The five values enable new sales on production after redeploy. Keep the Stripe resources in the same mode and account. Do not rotate price IDs while customers still use them without a migration.
- Run `npm run check:stripe` with production settings. This read-only check verifies the price records, any pinned portal configuration and the enabled webhook URL and event list. It cannot verify secret ownership or delivery. Run `npm run check:launch` separately for site and database checks. Check the Stripe mode in Admin → Settings and signed delivery in Workbench after deployment.
- Check the Netlify reconciliation job at 05:20 UTC. The app rechecks Stripe records after a return, a [subscription event](https://docs.stripe.com/billing/subscriptions/webhooks) and on the daily job. A paid invoice with the expected customer, subscription item, price, currency and total determines the access date. Failed renewals do not extend it. Refunds and disputes trigger an alert for manual review in Admin → Students. Review the charge in Stripe before changing access.
- To pause new sales, set `POLITEST_LIVE=no` and redeploy while retaining the five Stripe values. Existing renewals, portal access, webhook delivery and reconciliation continue. Already issued hosted sessions may still be open. Expire them in Stripe if needed. Manual student access changes leave subscriptions unchanged.
