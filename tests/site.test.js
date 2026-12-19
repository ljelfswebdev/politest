import { groupLinks } from "../src/lib/admin/structure.js";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { testStore } from "./adapter.js";
import { siteDocument, siteFields, saveSite } from "../src/lib/admin/site.js";
import { restoreContent, exportContent, validateBackup } from "../src/lib/admin/backup.js";
import { catalogue, revision } from "../src/lib/admin/catalogue.js";
import { start } from "../src/lib/learning/attempts.js";
import { billingPeriods } from "../src/lib/billing/periods.js";
const admin = { role: "admin", _id: "test-admin" };
const visitor = { role: "student", _id: "test-student" };
beforeEach(() => {
  globalThis.__politestTestAdapter = testStore({ posts: true });
});

test("Plus periods upgrade monthly pricing and preserve savings across export and restore", async () => {
  const { fields, v } = await siteDocument();
  assert.equal(billingPeriods(fields.pricing).length, 1);
  const pricing = {
    ...fields.pricing,
    monthlyPrice: "4,99 €",
    quarterlyPrice: "12,99 €",
    annualPrice: "39,99 €",
    billingPeriod: "Period",
    monthlyLabel: "Month",
    quarterlyLabel: "Quarter",
    annualLabel: "Year",
    bestPrice: "Best",
    savingsLabel: "Save {amount} ({percent})",
    monthlyEquivalent: "{price}/mo",
    savingsBasis: "Compared with monthly",
  };
  const save = (patch) =>
    saveSite(admin, { version: v, changes: { pricing: { ...pricing, ...patch } } });
  for (const patch of [
    { quarterlyPrice: "14,97 €" },
    { annualPrice: "51,96 €" },
    { annualPrice: "39.99 €" },
    { bestPrice: "" },
    { savingsLabel: "Save {amount}" },
    { monthlyEquivalent: "{wrong}" },
  ]) {
    await assert.rejects(save(patch), { status: 422 });
  }
  await save({});
  const backup = await exportContent(admin);
  const invalid = structuredClone(backup);
  delete invalid.fields.pricing.quarterlyPrice;
  assert.throws(() => validateBackup(invalid));
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await restoreContent(backup);
  const restored = (await siteFields()).pricing;
  assert.deepEqual(restored, pricing);
  const [, quarter, year] = billingPeriods(restored);
  assert.equal(quarter.savings, "Save 1,98 € (13,2 %)");
  assert.equal(quarter.equivalent, "4,33 €/mo");
  assert.equal(year.savings, "Save 19,89 € (33,2 %)");
  assert.equal(year.equivalent, "3,33 €/mo");
  assert.equal(billingPeriods({ ...restored, annualPrice: "36,00 €" })[2].equivalent, "3,00 €/mo");
});

test("independent audience content, shared page settings and conflicting writes", async () => {
  const { fields, v } = await siteDocument();
  const guest = { ...fields.guest, heading: "Guest update", primaryLink: "/gramatica" };
  const changes = { guest, faq: [["Test?", "Response"]] };
  await assert.rejects(saveSite(visitor, { version: v, changes }), { status: 403 });
  const next = await saveSite(admin, { version: v, changes });
  assert.equal(next.version, v + 1);
  assert.deepEqual((await siteFields()).guest, guest);
  assert.deepEqual((await siteFields()).member, fields.member);
  await assert.rejects(saveSite(admin, { version: v, changes }), { status: 409 });
  const member = { ...fields.member, heading: "Signed in {nombre}", intro: "{siguiente}" };
  await saveSite(admin, { version: next.version, changes: { member } });
  assert.deepEqual((await siteFields()).member, member);
  assert.deepEqual((await siteFields()).guest, guest);
  assert.deepEqual((await siteFields()).faq, changes.faq);
});

test("invalid form data never replaces the published copy", async () => {
  const { fields, v } = await siteDocument();
  for (const change of [
    { heading: "" },
    { eyebrow: "<b>text</b>" },
    { primaryLink: "//example.test" },
    { primaryLink: "javascript:void(0)" },
    { cover: { id: "bad" } },
    { position: "broken" },
    { extra: "0" },
  ]) {
    await assert.rejects(
      saveSite(admin, { version: v, changes: { guest: { ...fields.guest, ...change } } }),
    );
  }
  await assert.rejects(saveSite(admin, { version: v, changes: { oops: "test" } }));
  assert.deepEqual(await siteFields(), fields);
});

test("all editable sections round trip, answer keys stay private and old attempts keep the old questions", async () => {
  const { fields, diagnostic, v } = await siteDocument();
  const input = { mode: "diagnostic" };
  const a = await start(input, "guest:before");
  const next = structuredClone(diagnostic);
  next[0].prompt = "Test version 2";
  await saveSite(admin, { version: v, changes: { ...fields, diagnostic: next } });
  const b = await start(input, "guest:after");
  assert.equal(b.questions[0].prompt, next[0].prompt);
  assert.notEqual(a.questions[0].prompt, b.questions[0].prompt);
  assert.ok(!Object.hasOwn(await siteFields(), "diagnostic"));
  assert.equal(b.questions[0].answer, undefined);
});
test("editorial backups restore once and empty stores never serve starter lessons", async () => {
  await assert.rejects(exportContent(visitor), { status: 403 });
  const backup = await exportContent(admin);
  assert.equal(backup.revisions.length, 82);
  assert.equal(backup.posts.length, 9);
  assert.equal(backup.users, undefined);
  const incomplete = structuredClone(backup);
  delete incomplete.fields.forms;
  assert.throws(() => validateBackup(incomplete));
  const bad = structuredClone(backup);
  bad.revisions[0].pack.schemaVersion = 3;
  assert.throws(() => validateBackup(bad));
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await assert.rejects(catalogue(), { status: 503 });
  await assert.rejects(siteDocument(), { status: 503 });
  await assert.rejects(revision("absent"), { status: 404 });
  assert.equal(await restoreContent(backup), 82);
  await assert.rejects(restoreContent(backup), { status: 409 });
  const doc = await catalogue();
  assert.equal(Object.keys(doc.items).length, 82);
  assert.equal((await revision(doc.items.g25.live.hash)).topic.id, "g25");
  assert.deepEqual(await siteFields(), backup.fields);
});

test("dropdown labels survive menu editing, export and restore, leaving footer links flat", async () => {
  const { fields, v } = await siteDocument();
  const menus = structuredClone(fields.menus);
  const links = [
    { label: "A", link: "/a", group: "Group" },
    { label: "B", link: "/b" },
    { label: "C", link: "/c", group: "Group" },
  ];
  menus.items[0].links = links;
  for (const group of ["<em>", "x".repeat(46), 5]) {
    const invalid = structuredClone(menus);
    invalid.items[0].links[0].group = group;
    await assert.rejects(saveSite(admin, { version: v, changes: { menus: invalid } }), {
      status: 422,
    });
  }
  await saveSite(admin, { version: v, changes: { menus } });
  const backup = await exportContent(admin);
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await restoreContent(backup);
  const restored = (await siteFields()).menus.items[0].links;
  assert.deepEqual(restored, links);
  assert.deepEqual(groupLinks(restored), [
    { label: "Group", children: [links[0], links[2]] },
    links[1],
  ]);
});
