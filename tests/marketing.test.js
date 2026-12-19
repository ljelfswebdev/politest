import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { testStore } from "./adapter.js";
import { store } from "../src/lib/db.js";
import { control, configure, collection, reserve, periods } from "../src/lib/marketing/control.js";
import { command, daily, dashboard } from "../src/lib/marketing/service.js";
import { instagram, shareable } from "../src/lib/marketing/instagram.js";
import { syncInstagram } from "../src/lib/marketing/insights.js";
import { compose, outreach } from "../src/lib/marketing/growth.js";
import { signal } from "../src/lib/marketing/events.js";
import { slot } from "../src/lib/marketing/calendar.js";

const admin = { role: "admin", active: true, _id: "staff" };
const env = {
  VERCEL_ENV: "production",
  POLITEST_MARKETING: "enabled",
  CRON_SECRET: "0".repeat(32),
  POLITEST_MARKETING_OPENAI_KEY: "fixture",
  NEXT_PUBLIC_SITE_URL: "https://example.test",
};
const meta = { ...env, POLITEST_INSTAGRAM_USER_ID: "123", POLITEST_INSTAGRAM_TOKEN: "test" };
const now = Date.parse("2027-01-04T12:00:00Z");
const enable = () => configure(admin, { action: "toggle", enabled: true, revision: 0 }, env, now);
const draft = {
  title: "Synthetic",
  summary: "English review only",
  body: "Sample caption",
  card: "Test ___",
  a: "First",
  b: "Second",
  c: "Third",
  d: "Fourth",
  answer: "Third",
  altText: "Alternative",
  explanation: "Reason",
};
const lead = {
  name: "Sample",
  city: "Example",
  url: "https://school.test/course",
  instagram: "",
  reason: "Verified",
};
const list = (kind) => store().list(collection(kind, env));
function fakeAI(url, options) {
  assert.equal(url, "https://api.openai.com/v1/responses");
  const req = JSON.parse(options.body);
  assert.equal(req.store, false);
  assert.doesNotMatch(options.body, /person@example|Private notes/);
  const output = [];
  if (req.tools) output.push({ type: "web_search_call", action: { sources: [{ url: lead.url }] } });
  output.push({
    content: [
      {
        type: "output_text",
        text: JSON.stringify(
          req.tools ? { results: [lead, { ...lead, url: "https://unverified.test" }] } : draft,
        ),
      },
    ],
  });
  return Response.json({ usage: { input_tokens: 50, output_tokens: 120 }, output });
}
beforeEach(async () => {
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await store().save("site", { _id: "main", fields: { campaign: [] }, diagnostic: [] });
  await store().save("catalogues", { _id: "main", items: {} });
});
test("Madrid dates cover all regions and preserve both weekly reel slots", () => {
  const days = Array.from({ length: 228 }, (_, i) => slot({}, now + 86400000 * i));
  assert.equal(new Set(days.map((d) => d.city)).size, 57);
  assert.equal(new Set(days.map((d) => d.region)).size, 19);
  assert.deepEqual(
    days
      .slice(0, 7)
      .filter((d) => d.design === "reel")
      .map((d) => d.weekday),
    [3, 6],
  );
  assert.equal(periods(Date.parse("2027-03-28T22:05:00Z")).day, "2027-03-29");
});
test("starting from off and paused requires explicit consent and the current revision", async () => {
  await configure(admin, { action: "pause", paused: true }, env, now);
  const launch = { action: "toggle", enabled: true, revision: 1 };
  await assert.rejects(configure(admin, launch, env, now), { status: 409 });
  await assert.rejects(configure(admin, { ...launch, resume: true, revision: 0 }, env, now), {
    status: 409,
  });
  assert.equal((await control(env)).paused, true);
  assert.deepEqual(await daily(env, now, fakeAI), { skipped: true });
  const started = await configure(admin, { ...launch, resume: true }, env, now);
  assert.equal(started.enabled, true);
  assert.equal(started.paused, false);
});
test("launch claims one social slot, verifies prospect sources and never contacts them", async () => {
  await enable();
  const results = await Promise.all([daily(env, now, fakeAI, true), daily(env, now, fakeAI)]);
  assert.equal(results.filter((r) => r.state === "ready").length, 1, JSON.stringify(results));
  const panel = await dashboard(admin, env, now);
  assert.equal(panel.docs.length, 1);
  assert.equal(panel.docs[0].state, "draft");
  assert.equal(panel.docs[0].body.match(/#/g).length, 5);
  assert.equal(panel.leads.length, 1);
  assert.equal(panel.leads[0].permittedAt, null);
  assert.equal(panel.outbox.length, 0);
  await assert.rejects(reserve("research", env, now), { status: 409 });
  assert.equal((await control(env)).usage.spent, 10000 + 2 * 578);
});
test("pre-existing review dates suppress AI social work, Friday also creates an article and report", async () => {
  await enable();
  const date = now + 86400000;
  const input = {
    ...draft,
    action: "save",
    kind: "social",
    scheduled: periods(date).day,
    options: [draft.a, draft.b, draft.c, draft.d],
    design: "quiz",
    link: "/diagnostico",
    version: 0,
  };
  const saved = await command(admin, input, env, date);
  await assert.rejects(command(admin, { ...input, card: "Another question" }, env, date), {
    status: 409,
  });
  const result = await daily(env, date, () => assert.fail("duplicate request"));
  assert.equal(result.state, "ready");
  assert.equal((await list("jobs"))[0].draftId, saved.id);
  await daily(env, now + 4 * 86400000, fakeAI);
  assert.equal((await list("jobs"))[0].report.paid, 0);
  assert.ok((await list("drafts")).some((r) => r.kind === "article" && r.state === "draft"));
});
test("permission is checked again on delivery, private notes and addresses stay outside AI requests", async () => {
  await enable();
  const input = {
    ...lead,
    action: "lead",
    version: 0,
    stage: "interested",
    permission: "Requested demo",
    notes: "Private notes",
    email: "person@example.test",
    next: "2027-01-01",
  };
  const { id } = await command(admin, input, env, now);
  const row = await compose({ id, version: 1 }, env, now, fakeAI);
  await outreach(
    { ...row, step: "approve", version: 1, title: "Subject", body: "Approved" },
    env,
    now,
  );
  const link = await outreach({ ...row, step: "open", version: 2 }, env, now);
  assert.match(link.href, /^mailto:/);
  await command(admin, { ...input, id, stage: "blocked", version: 1 }, env, now);
  await assert.rejects(
    outreach({ ...row, step: "send", version: 2 }, env, now, () => assert.fail()),
    { status: 409 },
  );
  const ref = {
    source: "partner",
    campaign: (await list("leads"))[0].code,
    event: "visit",
    token: "a".repeat(36),
  };
  await assert.rejects(signal(ref, env, now), { status: 404 });
});
test("Instagram receives only approved media with temporary access and keeps ambiguous publishes locked", async () => {
  await enable();
  for (const design of ["quiz", "reel", "post"]) {
    const doc = await store().save(collection("drafts", env), {
      _id: design,
      id: design,
      kind: "social",
      design,
      ...draft,
      state: "approved",
    });
    const input = { id: doc.id, version: 1, confirmed: true };
    let images = 0;
    const simulate = async (url, options) => {
      if (url.includes("status_code")) return Response.json({ status_code: "FINISHED" });
      const data = JSON.parse(options.body);
      assert.ok(!options.body.includes(draft.summary));
      if (data.image_url || data.video_url) {
        images++;
        const ticket = new URL(data.image_url || data.video_url).searchParams.get("ticket");
        const claim = await store().get(collection("drafts", env), doc.id);
        assert.ok(shareable(claim, ticket, now));
        assert.ok(!shareable(claim, ticket, now + 600001));
        assert.ok(!shareable(claim, "a", now));
      }
      if (url.includes("/media_publish") && design === "post") throw Error("Timeout");
      return Response.json({ id: "456" });
    };
    await assert.rejects(instagram(admin, { ...input, confirmed: false }, meta, now, simulate));
    const send = instagram(admin, input, meta, now, simulate);
    if (design === "post") await assert.rejects(send);
    else await send;
    assert.equal(images, design === "quiz" ? 2 : 1);
    const saved = await store().get(collection("drafts", env), doc.id);
    assert.equal(saved.state, design === "post" ? "uncertain" : "posted");
    assert.ok(!saved.ticket);
  }
  await syncInstagram(meta, now, async (url) => {
    if (url.includes("followers_count")) return Response.json({ followers_count: 250 });
    if (url.includes("/comments"))
      return Response.json({ data: [{ id: "1234", text: "person@example.test hello" }] });
    return Response.json({ data: [{ name: "views", values: [{ value: 45 }] }] });
  });
  const panel = await dashboard(admin, meta, now);
  assert.equal(panel.growth.followers, 250);
  assert.equal(panel.growth.ranked[0].views, 45);
  assert.ok(!panel.comments[0].question.includes("@"));
});
