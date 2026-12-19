import assert from "node:assert/strict";
import test from "node:test";
import { testStore } from "./adapter.js";
import { snapshotData } from "./fixtures.js";
import {
  rankedErrors,
  retryPool,
  weeklyPaper,
  weeklyPlan,
  weekOf,
} from "../src/lib/learning/coaching.js";
import { reviewProgress } from "../src/lib/learning/progress.js";
import { report, saveStudy } from "../src/lib/learning/study.js";
import { start, owned, submit, saveAnswer, history } from "../src/lib/learning/attempts.js";
import { applyChange, project } from "../src/lib/learning/assessment.js";
import { validateBackup, exportContent, restoreContent } from "../src/lib/admin/backup.js";
import { siteDocument, saveSite } from "../src/lib/admin/site.js";
import { store } from "../src/lib/db.js";

const day = 86400000;
const now = Date.parse("2026-12-19T12:00Z");
const user = { _id: "learner", role: "student", active: true, zone: "Europe/Madrid" };
const admin = { _id: "editor", role: "admin" };
const snapshot = snapshotData();
const edition = { skip: !snapshot.fields.studio?.retryFive };

test("ranking is independent of order, skips blanks and respects restricted topics", () => {
  const lessons = ["a", "b", "c", "d"].map((id) => ({ id, access: id === "c" ? "plus" : "free" }));
  const rows = ["a", "a", "b", "b", "c", "c", "d", "d"].map((topic, i) => ({
    topic,
    id: String(i),
    key: topic + "/1",
    correct: i === 1,
    blank: i === 6,
    assisted: i === 7,
  }));
  const ranked = rankedErrors(rows, lessons, user);
  assert.deepEqual(
    ranked.map((r) => r.lesson.id),
    ["b", "a", "d"],
  );
  assert.equal(ranked[2].total, 1);
  assert.deepEqual(rankedErrors(rows.reverse(), lessons, user), ranked);
  const item = { type: "single", objective: "x", stage: "easy", prompt: "test" };
  const pack = {
    topic: { objectives: { x: {} } },
    questions: [
      item,
      item,
      { ...item, objective: "y" },
      { ...item, stage: "selfTest", prompt: "other" },
    ],
  };
  assert.deepEqual(retryPool(pack, "x"), [item]);
  assert.deepEqual(retryPool(pack, "missing"), []);
});

test("elimination is reversible, independent of selection and never gives advance feedback", () => {
  const q = {
    id: "row",
    options: [
      { id: "a", text: "one", reason: "first" },
      { id: "b", text: "two", reason: "second" },
    ],
    answer: "a",
    type: "single",
  };
  const a = { questions: [q], practice: true, checked: {}, answers: {}, assisted: {}, flags: {} };
  const change = (patch) => applyChange(a, { index: 0, ...patch });
  change({ value: "b", discarded: ["a"] });
  assert.equal(a.answers.row, "b");
  assert.deepEqual(project(a).corrections, {});
  assert.equal(project(a).questions[0].options[0].reason, undefined);
  change({ discarded: [] });
  assert.deepEqual(a.discarded.row, []);
  assert.throws(() => change({ discarded: ["missing"] }));
  a.practice = false;
  assert.throws(() => change({ discarded: ["a"] }));
  a.practice = true;
  change({ discarded: ["a"], commit: true });
  const c = project(a).corrections.row;
  assert.equal(c.correct, false);
  assert.ok(c.reasoning[1].selected && c.reasoning[0].discarded);
  change({ discarded: [] });
  assert.deepEqual(a.discarded.row, ["a"]);
});

test("only fresh unaided recall after a delay earns retention, with no penalty for missed days", () => {
  const rows = [];
  const add = (days, id, extra = {}) => {
    rows.push({
      _id: id,
      submitted: now + days * day,
      results: [{ id, topic: "a", key: "a/1", correct: true, ...extra }],
    });
    return reviewProgress(rows);
  };
  assert.equal(add(0, "blank", { blank: true, correct: false }).queue.length, 0);
  add(0, "miss", { correct: false });
  assert.equal(add(0, "new").queue[0].due, now + day);
  assert.equal(add(1, "new").retained.size, 0);
  assert.equal(add(2, "hint", { assisted: true }).retained.size, 0);
  const delayed = add(5, "fresh");
  assert.equal(delayed.retained.size, 1);
  assert.equal(delayed.queue[0].due, now + 8 * day);
  assert.equal(add(8, "later").queue[0].due, now + 15 * day);
  assert.equal(add(15, "last").queue.length, 0);
  assert.equal(add(16, "again", { correct: false }).retained.size, 0);
});

test("weekly goals use local Mondays, private marks and completed work", async () => {
  const edge = Date.parse("2026-12-20T23:30Z");
  assert.equal(weekOf(edge, "Europe/Madrid"), "2026-12-21");
  assert.equal(weekOf(edge, "Atlantic/Canary"), "2026-12-14");
  const papers = ["a", "b"].map((id) => ({
    id,
    hash: id,
    access: "free",
    routes: ["guardia-civil"],
  }));
  const { week, paper } = weeklyPaper(papers, now);
  assert.notEqual(weeklyPaper(papers, now + day * 7).paper.id, paper.id);
  const a = {
    mode: "paper",
    source: paper.id,
    exam: true,
    revision: paper.hash,
    access: "free",
    challenge: week,
    started: now - 100,
    submitted: now - 80,
    localDay: "2026-12-19",
    score: { correct: 12, net: 12, blank: 0, total: 20 },
  };
  const rows = [
    a,
    { ...a, submitted: now - 50, repeat: true, score: { ...a.score, net: 18 } },
    { ...a, mode: "retry", practice: true },
  ];
  const plan = weeklyPlan(rows, papers, user, now);
  assert.equal(plan.reviews, 1);
  assert.equal(plan.best.score.net, 18);
  assert.equal(plan.completed, true);
  assert.equal(report(rows, now, user.zone).mocks[0].net, 12);
  assert.equal(weeklyPlan([], papers, user, now).best, undefined);
  globalThis.__politestTestAdapter = testStore({ empty: true });
  await store().save("users", user);
  await saveStudy(user, { action: "weeklyGoal", goal: 4 });
  assert.equal((await store().get("users", user._id)).weeklyReviews, 4);
  await assert.rejects(saveStudy(user, { action: "weeklyGoal", goal: 0 }), { status: 422 });
});

test(
  "published diagnostics have a strict five-item retry for each missed rule",
  edition,
  async () => {
    globalThis.__politestTestAdapter = testStore({ snapshot });
    const plus = { ...user, tierOverride: "plus" };
    await store().save("users", plus);
    for (const set of [snapshot.diagnostic, ...snapshot.fields.diagnostics]) {
      const initial = await start({ mode: "diagnostic" }, user._id, plus);
      const attempt = await owned(initial.id, user._id, plus);
      assert.deepEqual(
        attempt.questions.map((q) => q.id),
        set.map((q) => q.id),
      );
      for (const [index, q] of attempt.questions.entries()) {
        initial.v = (
          await saveAnswer(initial.id, user._id, plus, {
            index,
            value: q.options.find((o) => o.id !== q.answer).id,
            v: initial.v,
          })
        ).v;
      }
      await submit(initial.id, user._id, plus, initial.v);
      for (const q of set) {
        if (["extra-2", "extra-6"].includes(q.id)) assert.equal(q.objective, "rule2");
        const t = snapshot.items[q.topicId].live;
        const data = {
          mode: "retry",
          topic: t.id,
          revision: t.hash,
          objective: q.objective,
          attempt: initial.id,
          count: 5,
        };
        const first = await start(data, user._id, plus);
        const retry = await owned(first.id, user._id, plus);
        assert.equal(retry.questions.length, 5);
        assert.ok(
          retry.practice &&
            !first.repeat &&
            retry.questions.every((r) => r.objective === q.objective && r.topicId === t.id),
        );
        const mixed = await start({ ...data, format: "arrange" }, user._id, plus);
        assert.deepEqual(
          mixed.questions.map((r) => r.type),
          ["arrange", "single", "single", "single", "single"],
        );
        assert.ok(
          (await owned(mixed.id, user._id, plus)).questions.every(
            (r) => r.objective === q.objective,
          ),
        );
        assert.equal(mixed.questions[0].accepted, undefined);
        await assert.rejects(start(data, "other", null));
        await assert.rejects(start({ ...data, revision: "stale" }, user._id, plus));
        if (t.access === "plus") await assert.rejects(start(data, user._id, user));
      }
    }
  },
);

test(
  "weekly challenge has a fixed timer, resumes and provides a fresh follow-up",
  edition,
  async () => {
    globalThis.__politestTestAdapter = testStore({ snapshot });
    const papers = Object.values(snapshot.items)
      .map((i) => i.live)
      .filter((p) => p.kind === "paper");
    const { week, paper } = weeklyPaper(papers, Date.now());
    const data = { challenge: week, slug: paper.slug, mode: "paper", timed: true, minutes: 20 };
    await assert.rejects(start(data, "guest"));
    await assert.rejects(start({ ...data, minutes: 15 }, user._id, user));
    const game = await start(data, user._id, user);
    assert.equal(game.practice, false);
    assert.equal((await start(data, user._id, user)).id, game.id);
    const a = await submit(game.id, user._id, user, game.v);
    assert.equal(a.challenge, week);
    assert.ok(Math.abs(a.deadline - a.started - 1200000) < 1000);
    const target = a.results.find((r) => snapshot.items[r.topic]?.live.access === "free");
    const follow = await start(
      {
        mode: "retry",
        count: 1,
        attempt: a._id,
        objective: target.objective,
        topic: target.topic,
        revision: snapshot.items[target.topic].live.hash,
      },
      user._id,
      user,
    );
    assert.equal(follow.questions.length, 1);
    assert.equal(follow.repeat, false);
    assert.equal((await history("other")).length, 0);
  },
);

test(
  "coaching fields and objective changes validate and survive editorial restore",
  edition,
  async () => {
    globalThis.__politestTestAdapter = testStore({ snapshot, posts: true });
    const { fields, diagnostic, v } = await siteDocument();
    await assert.rejects(
      saveSite(admin, { version: v, changes: { studio: { ...fields.studio, retryFive: "" } } }),
    );
    const changed = structuredClone(diagnostic);
    changed[0].objective = "invalid";
    await assert.rejects(saveSite(admin, { version: v, changes: { diagnostic: changed } }));
    changed[0].objective = "rule2";
    const studio = { ...fields.studio, retryFive: "Test label" };
    await saveSite(admin, { version: v, changes: { diagnostic: changed, studio } });
    const exported = await exportContent(admin);
    validateBackup(exported);
    globalThis.__politestTestAdapter = testStore({ empty: true });
    await restoreContent(exported);
    const result = await siteDocument();
    assert.deepEqual(result.fields.studio, studio);
    assert.deepEqual(result.diagnostic, changed);
  },
);
