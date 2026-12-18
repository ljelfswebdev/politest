import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { testStore } from "./adapter.js";
import { store } from "../src/lib/db.js";
import { examScore, examRoute, scoredQuestions } from "../src/lib/learning/exam.js";
import { correction } from "../src/lib/learning/assessment.js";
import { start, submit, saveAnswer, owned } from "../src/lib/learning/attempts.js";
import { score } from "../src/lib/learning/constants.js";
import { saveSite } from "../src/lib/admin/site.js";
import { describe } from "../src/lib/admin/catalogue.js";
import { exportContent, restoreContent, validateBackup } from "../src/lib/admin/backup.js";
import { editionPlan, editionDigest } from "../src/lib/admin/edition.js";
import { validateLesson, validatePaper } from "../src/lib/admin/validation.js";

const admin = { role: "admin", _id: "admin" };
const opt = (_, i) => ({ id: "k" + i, text: "dummy-" + i, reason: "private-" + i });
const makeQ = (id, n) => ({
  id: id + "-q" + n,
  prompt: id + " prompt " + n,
  feedback: { es: "feedback es", en: "feedback en" },
  type: "single",
  options: Array.from({ length: 4 }, opt),
  answer: "k3",
});
function examCopy() {
  const fields = (keys) => Object.fromEntries(keys.split(" ").map((k) => [k, "test " + k]));
  return {
    ...fields(
      "nav label title intro findings method modelA modelB keyText missing calculator correct errors blank invalid button",
    ),
    player: {
      ...fields(
        "review pace net onTarget passed below reserve reserveNotice noReserve excluded threshold formula format cumulative mix",
      ),
      substitution: "test {n}",
    },
    sessions: [
      {
        year: "2025",
        title: "test",
        focus: "test",
        paperA: "https://example.test/a.pdf#page=2",
        paperB: "https://example.test/b.pdf",
        keyPdf: "",
        reviewLink: "/gramatica",
        reviewText: "study",
      },
    ],
  };
}

async function buildFixture(annulled = 0, withPractice = false) {
  const source = await exportContent(admin);
  const lesson = source.revisions.find((r) => r.pack.kind === "lesson").pack;
  const route = { ...source.revisions.find((r) => r.pack.kind === "route").pack, id: examRoute };
  const data = structuredClone(source);
  data.replaces = editionDigest(source);
  data.fields.exam = examCopy();
  data.fields.demos = Array.from({ length: 3 }, (_, i) => makeQ("demo", i));
  data.diagnostic = Array.from({ length: 10 }, (_, i) => ({
    ...makeQ("diag", i),
    topicId: "unit-a",
    objective: "form",
  }));
  data.items = {};
  const paper = {
    schemaVersion: 1,
    kind: "paper",
    id: "mock",
    slug: "mock",
    route: examRoute,
    access: "free",
    title: "sample",
    description: "sample",
    minutes: 20,
    annulled,
    questions: Array.from({ length: 21 }, (_, i) => ({
      ...makeQ("mock", i),
      group: "group",
      anchor: "unit-a#form",
      objective: "form",
    })),
  };
  const units = ["unit-a", "unit-b", "unit-c"].map((id) => {
    const unit = structuredClone(lesson);
    if (!withPractice) delete unit.patterns;
    delete unit.drills;
    const ids = new Map(unit.questions.map((q, i) => [q.id, id + "-q" + i]));
    unit.topic = {
      ...unit.topic,
      id,
      slug: id,
      routes: [examRoute],
      level: "Examen",
      access: id === "unit-c" ? "plus" : "free",
    };
    unit.questions = unit.questions.map(({ stage, objective }, i) => ({
      ...makeQ(id, i),
      stage,
      objective,
    }));
    unit.sets = unit.sets.map((s) => ({
      ...s,
      questionIds: s.questionIds.map((key) => ids.get(key)),
    }));
    return unit;
  });
  data.revisions = [route, paper, ...units].map((pack) => {
    const live = describe(pack);
    data.items[live.id] = { live, draft: live, status: "published" };
    return { _id: live.hash, key: live.id, pack };
  });
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await restoreContent(data);
  return { data, paper, route, source };
}
beforeEach(() => {
  globalThis.__politestTestAdapter = testStore({ posts: true });
});
test("net score uses exact thirds at both thresholds and excludes unused reserves", () => {
  for (let correct = 0; correct <= 20; correct++)
    for (let incorrect = 0; incorrect <= 20 - correct; incorrect++) {
      const s = examScore(correct, incorrect);
      assert.equal(s.passed, 3 * correct - incorrect >= 24);
      assert.equal(s.target, 3 * correct - incorrect >= 54);
      assert.equal(s.net, Math.max(0, (3 * correct - incorrect) / 3));
    }
  assert.equal(score({ ...examScore(18, 2), total: 20 }), "17,33/20");
  const ids = Array.from({ length: 21 }, (_, i) => i + 1);
  for (let n = 0; n <= 20; n++)
    assert.deepEqual(
      scoredQuestions(ids, n),
      ids.filter((id) => id !== (n || 21)),
    );
  assert.throws(() => scoredQuestions(ids, 21));
});
test("frozen mock gives no hints or option explanations, clears an answer and scores only twenty", async () => {
  await buildFixture();
  let state = await start({ mode: "paper", slug: "mock", timed: true, minutes: 15 }, "guest");
  assert.ok(Math.abs(state.deadline - state.serverTime - 900000) < 2000);
  assert.doesNotMatch(JSON.stringify(state), /private-|feedback es|unit-a|group/);
  const original = await owned(state.id, "guest");
  const answer = async (i, ok) => {
    const q = original.questions[i];
    const value = ok === null ? "" : q.options.find((o) => (o.id === q.answer) === ok).id;
    state = await saveAnswer(state.id, "guest", null, {
      index: i,
      v: state.v,
      value,
      commit: true,
      hint: true,
    });
  };
  for (let i = 0; i < 9; i++) await answer(i, true);
  for (let i = 9; i < 13; i++) await answer(i, false);
  await answer(12, null);
  await answer(20, false);
  assert.deepEqual(state.corrections, {});
  const done = await submit(state.id, "guest");
  assert.deepEqual(done.score, {
    correct: 9,
    incorrect: 3,
    blank: 8,
    total: 20,
    review: 0,
    net: 8,
    passed: true,
    target: false,
  });
  assert.equal(done.results.length, 20);
  assert.ok(!done.results.some((r) => r.id === "mock-q20"));
  assert.ok(
    correction(done.questions[0], done.answers["mock-q0"]).reasoning.every(
      (o) => o.text.at(-1) === o.reason.at(-1),
    ),
  );
});
test("an annulment replaces the selected question with the reserve and validates the mock format", async () => {
  const { paper, route } = await buildFixture(4);
  for (const bad of [
    { annulled: -1 },
    { annulled: 21 },
    { minutes: 60 },
    { questions: paper.questions.slice(0, 20) },
  ])
    assert.throws(() => validatePaper({ ...paper, ...bad }, [route]));
  const bad = structuredClone(paper);
  delete bad.questions[0].options[2].reason;
  assert.throws(() => validatePaper(bad, [route]));
  bad.questions[0].options.pop();
  assert.throws(() => validatePaper(bad, [route]));
  const state = await start({ mode: "paper", slug: "mock" }, "guest");
  const a = await owned(state.id, "guest");
  a.answers[a.questions[20].id] = a.questions[20].answer;
  await store().save("attempts", a, a.v);
  const done = await submit(state.id, "guest");
  assert.equal(done.score.net, 1);
  assert.equal(done.score.blank, 19);
  assert.ok(
    done.results.some((q) => q.id === "mock-q20") && !done.results.some((q) => q.id === "mock-q3"),
  );
});
test("cumulative questions are from studied, currently permitted topics and survive resuming", async () => {
  await buildFixture();
  const run = async (topic, stage, user = null) =>
    start({ mode: "lesson", topic, stage }, "guest", user);
  const first = await run("unit-a", "selfTest");
  assert.equal(first.cumulative, undefined);
  await submit(first.id, "guest");
  const plus = { active: true, role: "student", tierOverride: "plus" };
  const paid = await run("unit-c", "easy", plus);
  await submit(paid.id, "guest", plus);
  const next = await run("unit-b", "selfTest");
  assert.equal(next.cumulative, true);
  const a = await owned(next.id, "guest");
  assert.equal(a.questions.filter((q) => q.topicId === "unit-a").length, 4);
  assert.equal(a.questions.filter((q) => q.topicId === "unit-b").length, 6);
  assert.equal(new Set(a.issued).size, 10);
  assert.equal(a.access, "free");
  assert.equal((await start({ mode: "mixed" }, "guest")).questions.length, 10);
});
test("exam fields, public PDFs, reasons and scoring metadata round trip, rejecting stale publications", async () => {
  const { data, source } = await buildFixture();
  const plan = editionPlan(data, source, source, source.posts);
  assert.equal(Object.keys(plan.items).length, 5);
  assert.throws(() => editionPlan(data, { ...source, diagnostic: [] }, source, source.posts), {
    status: 409,
  });
  const exam = data.fields.exam;
  await saveSite(admin, { version: 1, changes: { exam } });
  for (const url of [
    "http://example.test/a.pdf",
    "javascript:alert(1)",
    "https://example.test/a.exe",
  ]) {
    const invalid = structuredClone(exam);
    invalid.sessions[0].paperA = url;
    await assert.rejects(saveSite(admin, { version: 2, changes: { exam: invalid } }), {
      status: 422,
    });
  }
  const backup = await exportContent(admin);
  validateBackup(backup);
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await restoreContent(backup);
  const again = await exportContent(admin);
  assert.deepEqual(again.fields.exam, exam);
  assert.deepEqual(again.diagnostic, data.diagnostic);
  assert.deepEqual(again.revisions, backup.revisions);
});

test("publishing a reviewed edition preserves old revisions, drafts, recipients and private records", async () => {
  const { data, source } = await buildFixture();
  const { publishEdition } = await import("../src/lib/admin/edition.js");
  const t = testStore({ posts: true, snapshot: source });
  const site = await t.get("site", "main");
  await t.save("site", { ...site, formRecipients: { sample: "inbox@example.test" } }, site.v);
  await t.save("users", { _id: "existing", billing: { value: "unchanged" } });
  const published = source.posts[0];
  const draft = source.posts[1];
  await t.save("posts", { ...draft, state: "draft" }, draft.v);
  source.posts[1] = await t.get("posts", draft._id);
  data.posts = data.posts.slice(2);
  data.posts.push({ ...published, _id: "new-article", exam: examRoute, cover: null });
  data.replaces = editionDigest(source);
  const session = {};
  const connection = {
    transaction: (fn) => fn(session),
    db: {
      collection(name) {
        assert.ok(["site", "posts", "catalogues", "audit", "revisions"].includes(name));
        return {
          findOne: ({ _id }) => t.get(name, _id),
          find: () => ({ toArray: () => t.list(name) }),
          bulkWrite: async (ops) =>
            t.insertMissing(
              name,
              ops.map(({ updateOne: u }) => ({ ...u.filter, ...u.update.$setOnInsert })),
            ),
          insertOne: (doc) => t.save(name, doc),
          insertMany: (docs) => t.insertMissing(name, docs),
          async updateOne({ _id, v }, patch, options) {
            assert.equal(options.session, session);
            await t.save(name, { ...(await t.get(name, _id)), ...patch.$set }, v);
            return { matchedCount: 1 };
          },
        };
      },
    },
  };
  assert.deepEqual(await publishEdition(connection, data, false), {
    items: 5,
    newPosts: 1,
    archived: 1,
  });
  assert.equal((await t.get("posts", published._id)).state, "release");
  const result = await publishEdition(connection, data, true);
  assert.equal((await t.get("posts", published._id)).state, "archived");
  assert.equal((await t.get("posts", draft._id)).state, "draft");
  assert.equal((await t.get("posts", "new-article")).state, "release");
  assert.equal((await t.get("users", "existing")).billing.value, "unchanged");
  assert.ok(await t.get("revisions", source.revisions[0]._id));
  assert.equal((await t.get("site", "main")).formRecipients.sample, "inbox@example.test");
  assert.deepEqual((await t.get("audit", result.audit)).before.fields, site.fields);
  await assert.rejects(publishEdition(connection, data, true), { status: 409 });
});

test("exam practice restores eight formats and preserves scored four-option items", async () => {
  const { data, route } = await buildFixture(0, true);
  const item = data.items["unit-a"].live;
  assert.equal(item.formats.length, 8);
  const actor = "guest:practice";
  for (const format of item.formats) {
    const input = { mode: "focus", topic: item.id, format, stage: "easy" };
    const game = await start(input, actor);
    assert.equal(game.questions.length, 10);
    assert.ok(game.questions.every((q) => q.type === format));
    assert.doesNotMatch(
      JSON.stringify(game.questions),
      /"(feedback|accepted|answer|reason|pairs|groups|turns)":/,
    );
    if (format === "single") {
      assert.ok(game.questions.every((q) => q.options.length === 4));
      const saved = await owned(game.id, actor);
      assert.ok(saved.questions.every((q) => q.options.every((option) => option.reason)));
    }
    await assert.rejects(start({ ...input, topic: "unit-c" }, actor), { status: 403 });
  }
  const backup = await exportContent(admin);
  const unit = backup.revisions.find((r) => r.key === item.id).pack;
  assert.deepEqual(unit.patterns, data.revisions.find((r) => r.key === item.id).pack.patterns);
  delete unit.patterns[0].variants;
  assert.throws(() => validateLesson(unit, [route]), /patterns.variants/);
});
