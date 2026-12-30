import test from "node:test";
import assert from "node:assert/strict";
import { siteOrigin } from "../src/lib/site-origin.js";
import { requiresSiteAccess } from "../src/lib/preview-access.js";
import { connections, scope } from "../src/lib/marketing/control.js";
import { clientAddress } from "../src/lib/request-security.js";
import { authorizedJob, enqueue } from "../netlify/jobs.mjs";
import { config as billing } from "../netlify/functions/reconcile.mjs";
import { config as marketing } from "../netlify/functions/marketing.mjs";
import worker from "../netlify/functions/jobs-background.mjs";
import { testStore } from "./adapter.js";
import { readFileSync } from "node:fs";

const production = {
  NETLIFY: "true",
  CONTEXT: "production",
  NEXT_PUBLIC_SITE_URL: "https://app.example.test",
  POLITEST_MARKETING: "enabled",
  CRON_SECRET: "s".repeat(40),
};
const context = {
  site: { url: production.NEXT_PUBLIC_SITE_URL },
  deploy: { context: "production", published: true },
};

test("Netlify previews stay private and use their own links and marketing sandbox", () => {
  for (const stage of ["deploy-preview", "branch-deploy", "unknown", undefined]) {
    const env = { ...production, CONTEXT: stage, DEPLOY_PRIME_URL: "https://preview.example.test" };
    assert.equal(siteOrigin(env), env.DEPLOY_PRIME_URL);
    assert.equal(requiresSiteAccess(env), true);
    assert.equal(scope(env), "sandbox");
    assert.equal(connections(env).allowed, false);
    assert.throws(() => siteOrigin({ ...env, DEPLOY_PRIME_URL: "" }));
  }
  const runtime = {
    POLITEST_NETLIFY_CONTEXT: "deploy-preview",
    POLITEST_PREVIEW_URL: "https://preview.example.test",
  };
  assert.equal(siteOrigin(runtime), runtime.POLITEST_PREVIEW_URL);
  assert.equal(requiresSiteAccess(runtime), true);
  assert.equal(siteOrigin(production), production.NEXT_PUBLIC_SITE_URL);
  assert.throws(() => siteOrigin({ ...production, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }));
  assert.equal(scope(production), "production");
  assert.equal(connections(production).allowed, true);
  assert.equal(connections({ ...production, POLITEST_MARKETING: "disabled" }).allowed, false);
  assert.equal(connections({ ...production, POLITEST_DEMO: "1" }).allowed, false);
  assert.equal(requiresSiteAccess(production), false);
});

test("Netlify requests have a separate client quota using the platform address", (t) => {
  const prior = process.env.POLITEST_NETLIFY_CONTEXT;
  t.after(() => {
    if (prior === undefined) delete process.env.POLITEST_NETLIFY_CONTEXT;
    else process.env.POLITEST_NETLIFY_CONTEXT = prior;
  });
  process.env.POLITEST_NETLIFY_CONTEXT = "production";
  const request = new Request(production.NEXT_PUBLIC_SITE_URL, {
    headers: { "x-forwarded-for": "192.0.2.15", "x-nf-client-connection-ip": "2001:db8::1" },
  });
  assert.equal(clientAddress(request), "2001:db8::1");
  request.headers.delete("x-nf-client-connection-ip");
  assert.equal(clientAddress(request), "unknown");
});

test("Netlify schedules agree with Vercel and only queue authenticated production work", async () => {
  const { crons } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url)));
  assert.deepEqual(
    [marketing.schedule, billing.schedule],
    crons.map((c) => c.schedule),
  );
  const sent = [];
  const send = async (url, init) => {
    assert.equal(url.origin, context.site.url);
    assert.equal(init.redirect, "error");
    sent.push(new Request(url, init));
    return new Response(null, { status: 202 });
  };
  const preview = { ...context, deploy: { context: "deploy-preview", published: false } };
  await enqueue("marketing", preview, production, send);
  for (const flags of [
    { POLITEST_MARKETING: "disabled" },
    { SITE_ACCESS_REQUIRED: "1" },
    { POLITEST_DISABLE_EXTERNAL: "1" },
    { POLITEST_MAINTENANCE: "1" },
  ])
    await enqueue("marketing", context, { ...production, ...flags }, send);
  assert.equal(sent.length, 0);
  await assert.rejects(enqueue("marketing", context, { ...production, CRON_SECRET: "" }, send));
  await assert.rejects(
    enqueue("billing", context, production, async () => new Response(null, { status: 403 })),
  );
  for (const job of ["marketing", "billing"]) {
    await enqueue(job, context, production, send);
    const req = sent.pop();
    assert.equal(await authorizedJob(req, preview, production), undefined);
    assert.equal(
      await authorizedJob(req, context, { ...production, CRON_SECRET: "z".repeat(40) }),
      undefined,
    );
    assert.equal(await authorizedJob(req, context, production), job);
  }
});

test("Netlify background jobs keep payments disabled and respect the marketing switch in admin", async (t) => {
  const previous = process.env;
  process.env = { ...previous, ...production };
  globalThis.__politestTestAdapter = testStore({ empty: true });
  t.after(() => {
    process.env = previous;
    delete globalThis.__politestTestAdapter;
  });
  for (const job of ["billing", "marketing"]) {
    await worker(
      new Request(context.site.url, {
        method: "POST",
        body: job,
        headers: { authorization: "Bearer " + production.CRON_SECRET },
      }),
      context,
    );
  }
  assert.deepEqual(await globalThis.__politestTestAdapter.list("marketing_production_jobs"), []);
});
