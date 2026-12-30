import { timingSafeEqual } from "node:crypto";

export function published(context, env) {
  return (
    context.deploy.context === "production" &&
    context.deploy.published === true &&
    env.POLITEST_MAINTENANCE !== "1" &&
    env.POLITEST_DISABLE_EXTERNAL !== "1" &&
    env.POLITEST_DEMO !== "1" &&
    env.SITE_ACCESS_REQUIRED !== "1" &&
    !env.SITE_ACCESS_SHA256
  );
}

// Scheduled functions have a short timeout. Queue longer work on the same
// Netlify site, using only platform metadata for the destination.
export async function enqueue(job, context, env = process.env, send = fetch) {
  if (!published(context, env)) return;
  if (job === "marketing" && env.POLITEST_MARKETING !== "enabled") return;
  if (!(env.CRON_SECRET?.length >= 32)) throw Error("Missing CRON_SECRET");
  const url = new URL("/.netlify/functions/jobs-background", context.site.url);
  if (url.protocol !== "https:") throw Error("Missing HTTPS site URL");
  const response = await send(url, {
    method: "POST",
    redirect: "error",
    headers: { Authorization: "Bearer " + env.CRON_SECRET },
    body: job,
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 202) throw Error("Netlify job was not accepted");
}

export async function authorizedJob(request, context, env = process.env) {
  if (!published(context, env) || request.method !== "POST" || !(env.CRON_SECRET?.length >= 32))
    return;
  const expected = Buffer.from("Bearer " + env.CRON_SECRET);
  const token = Buffer.from(request.headers.get("authorization") || "");
  if (token.length !== expected.length || !timingSafeEqual(token, expected)) return;
  const job = await request.text();
  if (job === "billing" || (job === "marketing" && env.POLITEST_MARKETING === "enabled"))
    return job;
}
