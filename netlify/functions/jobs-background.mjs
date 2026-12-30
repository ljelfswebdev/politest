import { authorizedJob } from "../jobs.mjs";

export default async function run(request, context) {
  const job = await authorizedJob(request, context);
  if (!job) return;
  // This entry point runs outside the Next.js build. Use the actual
  // published deployment context before loading the database or mailer.
  process.env.POLITEST_NETLIFY_CONTEXT = context.deploy.context;
  if (job === "marketing") {
    const { daily } = await import("../../src/lib/marketing/service.js");
    const result = await daily();
    if (result.state === "failed") throw Error("Daily marketing job failed");
  } else {
    const { reconcileAccounts } = await import("../../src/lib/billing/reconcile.js");
    const result = await reconcileAccounts();
    if (result.failed) throw Error("Subscription reconciliation failed");
  }
}
