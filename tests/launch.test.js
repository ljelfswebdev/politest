import { siteOrigin, hasLaunchDomain } from "../src/lib/site-origin.js";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { testStore } from "./adapter.js";
import { store } from "../src/lib/db.js";
import { markSheet } from "../src/lib/learning/exam.js";
import { saveStudy, dailyPlan, report } from "../src/lib/learning/study.js";
import { start, importWorksheet, submit } from "../src/lib/learning/attempts.js";
import { worksheet } from "../src/lib/learning/worksheet.js";
import { auditQuestions, validateDraft, fingerprint } from "../src/lib/admin/quality.js";
import { dashboard, command, daily, asset } from "../src/lib/marketing/service.js";
import {
  control,
  configure,
  reserve,
  settle,
  counters,
  collection,
} from "../src/lib/marketing/control.js";
import { signal, totals } from "../src/lib/marketing/events.js";
import { suggest } from "../src/lib/marketing/assistant.js";
import {
  message,
  reminderFor,
  sendReminders,
  unsubscribe,
} from "../src/lib/marketing/reminders.js";
import { databaseStatus } from "../src/lib/database-status.js";
const admin = { role: "admin", _id: "a", active: true, email: "staff@example.test" };
const student = {
  role: "student",
  _id: "s",
  email: "test@example.test",
  active: true,
  verifiedAt: 123,
  remindersAt: 100,
};
const sample = {
  id: "s-1",
  kind: "social",
  title: "Test",
  day: 1,
  design: "quiz",
  card: "Synthetic question",
  answer: "yes",
  options: ["yes", "no", "test", "fixture"],
  explanation: "Synthetic correction",
  body: "Test post",
  altText: "Text equivalent",
  link: "/diagnostico",
};
const email = {
  id: "correo-1",
  kind: "email",
  title: "Email subject",
  body: "Message",
  link: "/diagnostico",
};
const env = {
  VERCEL_ENV: "production",
  CRON_SECRET: "f".repeat(32),
  POLITEST_MARKETING: "enabled",
  POLITEST_MARKETING_OPENAI_KEY: "fixture",
  AUTH_SECRET: "a".repeat(36),
  NEXT_PUBLIC_SITE_URL: "https://example.test",
  RESEND_API_KEY: "fixture",
  RESEND_FROM_EMAIL: "test@example.test",
};
const now = Date.parse("2026-12-18T12:00:00Z");
const codes = ["A", "B", "C", "D"];
beforeEach(async () => {
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await store().save("users", student);
  await store().save("site", {
    _id: "main",
    fields: {
      campaign: [sample, email],
      vocabulary: [{ id: "v", access: "plus", cards: [{ id: "w" }] }],
    },
    diagnostic: [],
  });
  await store().save("catalogues", { _id: "main", items: {} });
});
test("domain selection confines preview links and never falls back to localhost on Vercel", () => {
  const dev = { NEXT_PUBLIC_SITE_URL: "http://localhost:3000" };
  assert.equal(siteOrigin(dev), "http://localhost:3000");
  assert.equal(hasLaunchDomain(dev), false);
  const hosted = {
    ...dev,
    VERCEL_ENV: "production",
    VERCEL_PROJECT_PRODUCTION_URL: "production.example.test",
  };
  assert.equal(siteOrigin(hosted), "https://production.example.test");
  assert.equal(hasLaunchDomain(hosted), true);
  const custom = { ...hosted, NEXT_PUBLIC_SITE_URL: "https://custom.example.test/" };
  assert.equal(siteOrigin(custom), "https://custom.example.test");
  assert.equal(
    siteOrigin({ ...custom, VERCEL_ENV: "preview", VERCEL_URL: "preview.example.test" }),
    "https://preview.example.test",
  );
  assert.throws(() => siteOrigin({ ...dev, VERCEL_ENV: "production" }));
  assert.throws(() =>
    siteOrigin({ ...hosted, VERCEL_PROJECT_PRODUCTION_URL: "host.example.test/path" }),
  );
});
test("Mongo status distinguishes DNS, credentials and TLS without echoing secrets", () => {
  assert.match(
    databaseStatus({ code: "ECONNREFUSED", syscall: "querySrv", message: "example.test" }),
    /^DNS/,
  );
  assert.match(databaseStatus({ cause: { code: 18 } }), /Autenticación/);
  assert.doesNotMatch(databaseStatus({ code: "CERT_EXPIRED", message: "secret" }), /secret/);
});
test("manual answer grid scores exactly twenty and leaves the reserve unused", () => {
  const key = "A".repeat(21);
  const answers = [...Array(9).fill("A"), ...Array(3).fill("B"), ...Array(8).fill(""), "A"];
  const r = markSheet(key, answers);
  assert.deepEqual([r.net, r.correct, r.incorrect, r.blank, r.passed], [8, 9, 3, 8, true]);
  answers[20] = "B";
  assert.equal(markSheet(key, answers).net, 8);
  answers[12] = "C";
  assert.equal(markSheet(key, answers).passed, false);
  assert.equal(markSheet(key, ["Z"]), null);
  assert.equal(markSheet(null, answers), null);
});
test("same options and feedback in a new order and name-only changes fail publication", () => {
  const q = {
    id: "q",
    type: "single",
    prompt: "Marta ___ here.",
    feedback: { es: "EX es", en: "EX en" },
    answer: "A",
    options: codes.map((id) => ({ id, text: id, reason: "test " + id })),
  };
  const check = (second) =>
    auditQuestions([{ kind: "lesson", topic: { level: "Examen" }, questions: [q, second] }], {
      diagnostic: [],
      fields: { demos: [], diagnostics: [] },
    });
  const q2 = { ...q, id: "r", prompt: "A different stem", options: q.options.toReversed() };
  assert.throws(() => check(q2), /opciones y explicaciones/);
  const q3 = {
    ...q2,
    prompt: "Alba ___ here",
    options: q.options.map((o) => ({ ...o, reason: "other " + o.id })),
  };
  assert.throws(() => check(q3), /variaciones/);
  assert.throws(() => check({ ...q3, prompt: "MARTA ____ here!" }), /duplicado/);
  assert.equal(check({ ...q3, prompt: "A different stem" }).exam, 2);
  assert.equal(fingerprint("Don’t"), fingerprint("DON'T"));
  assert.throws(() => validateDraft({ ...sample, options: codes }), { status: 422 });
  assert.throws(() => validateDraft({ ...sample, link: "//example.test" }), { status: 422 });
});
test("study notes, offline sheets and flashcards enforce ownership and tier", async () => {
  const attempt = {
    _id: "t",
    mode: "offline",
    access: "free",
    owner: "s",
    started: now,
    answers: {},
    assisted: {},
    checked: {},
    questions: [
      {
        id: "q",
        prompt: "<script>",
        type: "single",
        answer: "B",
        options: codes.map((id) => ({ id, text: "test" + id, reason: "private" })),
      },
    ],
  };
  await store().save("attempts", attempt);
  const note = { action: "note", attempt: "t", question: "q", text: "private" };
  await assert.rejects(saveStudy(student, note), { status: 422 });
  const input = { id: "t", version: 1, answers: ["B"] };
  await assert.rejects(importWorksheet({ ...student, _id: "someone" }, input), { status: 404 });
  await assert.rejects(importWorksheet(student, { ...input, answers: ["Z"] }), { status: 422 });
  await assert.rejects(importWorksheet(student, { ...input, version: 9 }), { status: 409 });
  await importWorksheet(student, input);
  assert.equal((await store().get("attempts", "t")).score.correct, 1);
  assert.deepEqual(await importWorksheet(student, input), { id: "t" });
  await assert.rejects(saveStudy({ ...student, _id: "another" }, note), { status: 422 });
  await saveStudy(student, note);
  const person = await store().get("users", "s");
  assert.equal(person.studyNotes.length, 1);
  const retry = await start({ mode: "saved" }, "s", person);
  assert.ok(!retry.questions[0].answer);
  const file = worksheet({ ...retry, title: "test" }, {});
  assert.ok(file.includes("&lt;script&gt;"));
  assert.doesNotMatch(file, /private/);
  await saveStudy(student, { action: "remove", question: "q" });
  await assert.rejects(saveStudy(student, { action: "word", id: "w", state: "known" }), {
    status: 422,
  });
  await assert.rejects(saveStudy(student, { action: "minutes", minutes: 9 }), { status: 422 });
  await saveStudy(student, { action: "minutes", minutes: 10 });
  await saveStudy(student, { action: "consent", allow: false });
  assert.equal((await store().get("users", "s")).remindersAt, null);
  await submit(retry.id, "s", person, retry.v);
});
test("reports count first unassisted papers only and restrict the daily plan", () => {
  const a = {
    _id: "a",
    started: now - 60000,
    submitted: now,
    mode: "paper",
    source: "one",
    localDay: "2026-12-18",
    exam: {},
    access: "free",
    score: { total: 20, correct: 8, net: 8 },
    results: codes.concat("E").map((id) => ({ id, topic: "two", correct: false, key: "two/one" })),
  };
  const rows = [
    { ...a, usedHints: true, submitted: now - 100 },
    a,
    { ...a, _id: "b", submitted: now + 1 },
  ];
  const r = report(rows, now);
  assert.equal(r.current.days, 1);
  assert.equal(r.mocks.length, 1);
  assert.equal(r.mocks[0].id, "a");
  const tasks = dailyPlan(
    rows,
    ["plus", "free"].map((access, i) => ({
      id: i ? "two" : "one",
      access,
      level: "Examen",
      title: { es: "test" },
    })),
    student,
    now,
  );
  assert.equal(tasks.tasks.length, 1);
  assert.equal(tasks.tasks[0].id, "two");
});
test("marketing drafts, reviews and downloads are scoped, stale writes rejected and edits reset approval", async () => {
  await assert.rejects(asset(student, "s-1", env), { status: 403 });
  await assert.rejects(dashboard(student, env), { status: 403 });
  const input = { id: sample.id, version: 0, action: "approve" };
  await command(admin, input, env, now);
  await assert.rejects(command(admin, input, env, now), { status: 409 });
  await command(admin, { ...input, action: "posted", version: 1 }, env, now);
  await command(admin, { ...sample, action: "save", version: 2, title: "Revision" }, env, now);
  const card = await asset(admin, sample.id, env);
  assert.equal(card.state, "draft");
  assert.equal(card.history.length, 3);
  assert.equal((await dashboard(admin, {}, now)).docs[0].v, 0);
  const lead = {
    action: "lead",
    name: "Example",
    city: "Test",
    url: "https://www.example.test",
    version: 0,
    stage: "interested",
  };
  await assert.rejects(command(admin, lead, env, now), { status: 422 });
  await command(admin, { ...lead, permission: "opt in", email: "test@example.test" }, env, now);
  await assert.rejects(
    command(admin, { ...lead, stage: "research", url: "https://example.test/other" }, env, now),
    { status: 409 },
  );
});
test("campaign events deduplicate without recording student IDs, tokens or responses", async () => {
  const input = {
    event: "visit",
    source: "instagram",
    campaign: "s-1",
    token: "a".repeat(36),
    answers: "private",
  };
  assert.equal((await signal(input, env, now)).recorded, false);
  await configure(admin, { action: "toggle", enabled: true, revision: 0 }, env, now);
  assert.ok((await signal(input, env, now)).recorded);
  assert.ok(!(await signal(input, env, now)).recorded);
  await signal({ ...input, event: "start" }, env, now);
  const rows = await store().list(collection("signals", env));
  assert.equal(totals(rows)[0].start, 1);
  assert.ok(rows.every((r) => !r.owner && !r.answers && !r.token));
});
test("automation starts off, reserves in advance, can pause and runs at most once per Madrid day", async () => {
  assert.ok((await daily(env, now)).skipped);
  await configure(
    admin,
    { action: "preferences", revision: 0, focus: "topic", daily: 2, monthly: 5, articles: 1 },
    env,
    now,
  );
  await configure(admin, { action: "toggle", enabled: true, revision: 1 }, env, now);
  const hold = await reserve("social", env, now);
  await assert.rejects(reserve("social", env, now), { status: 409 });
  await settle(hold, 0, env);
  assert.equal(counters(await control(env), now).spent, 0);
  const fake = async () =>
    Response.json({
      usage: { input_tokens: 100, output_tokens: 50 },
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ title: "Test", body: "Test", summary: "Test" }),
            },
          ],
        },
      ],
    });
  const draft = await suggest({ kind: "article", topic: "test", level: "basic" }, env, now, fake);
  assert.equal(draft.title, "Test");
  assert.equal(counters(await control(env), now).today, 300);
  const offline = { ...env, POLITEST_MARKETING_OPENAI_KEY: "" };
  const results = await Promise.all([daily(offline, now), daily(offline, now)]);
  assert.equal(results.filter((r) => r.skipped).length, 1);
  assert.equal(results.filter((r) => r.state === "ready").length, 1);
  await configure(admin, { action: "pause", paused: true }, env, now);
  assert.ok((await daily(env, now + 86400000)).skipped);
  await assert.rejects(reserve("article", env, now), { status: 409 });
});
test("email delivery needs verified opt-in, an approved draft and a separate switch, with signed revocation", async () => {
  const live = { ...env, POLITEST_REMINDERS: "enabled" };
  const sender = async (m) => {
    assert.equal(m.to, student.email);
    return true;
  };
  assert.equal(reminderFor({ ...student, verifiedAt: null }, [], 101), null);
  assert.equal((await sendReminders(live, 101, sender)).sent, 0);
  await command(admin, { action: "approve", id: email.id, version: 0 }, env, 101);
  assert.equal((await sendReminders(live, 102, sender)).sent, 0);
  await configure(admin, { action: "toggle", enabled: true, revision: 0 }, env, now);
  assert.equal((await sendReminders(env, 102, sender)).sent, 0);
  assert.equal((await sendReminders(live, 102, sender)).sent, 1);
  assert.equal((await sendReminders(live, 103, sender)).sent, 0);
  const token = message(email, student, env).text.split("#")[1];
  assert.equal(await unsubscribe(token + "0", env, 104), false);
  assert.equal(await unsubscribe(token, env, 104), true);
  assert.equal(await unsubscribe(token, env, 105), false);
  assert.equal(reminderFor(await store().get("users", student._id), [], 106), null);
});

test("credentials and a previously enabled dashboard cannot bypass the marketing switch", async () => {
  const start = { action: "toggle", enabled: true, revision: 0 };
  const off = { ...env, POLITEST_MARKETING: undefined, POLITEST_REMINDERS: "enabled" };
  await assert.rejects(configure(admin, start, off), { status: 409 });
  await configure(admin, start, env, now);
  const panel = await dashboard(admin, off, now);
  assert.equal(panel.settings.enabled, true);
  for (const key of ["allowed", "ai", "mail", "cron", "reminders"]) {
    assert.equal(panel.ready[key], false);
  }
  assert.ok((await daily(off, now)).skipped);
  const brief = { kind: "article", topic: "example", level: "basic" };
  await assert.rejects(
    suggest(brief, off, now, () => assert.fail("external request")),
    {
      status: 409,
    },
  );
  assert.equal(counters(await control(off), now).spent, 0);
});
