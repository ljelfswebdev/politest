import assert from "node:assert/strict";
import { snapshotData } from "../tests/fixtures.js";
import { testStore } from "../tests/adapter.js";
import { check } from "../src/lib/learning/assessment.js";
import { start, owned, saveAnswer, submit } from "../src/lib/learning/attempts.js";
import { formats, tilesFor } from "../src/lib/learning/exercises.js";
import { difficulties, roundCount, usesPatterns } from "../src/lib/learning/practice-bank.js";
import { saveStudy } from "../src/lib/learning/study.js";

if (!process.env.POLITEST_TEST_SNAPSHOT)
  throw Error("Set POLITEST_TEST_SNAPSHOT to a private export.");
const data = snapshotData();
const db = testStore({ snapshot: data });
globalThis.__politestTestAdapter = db;
const student = { _id: "qa-student", active: true, role: "student", tierOverride: "plus" };
await db.save("users", student);
const counts = {
  lessons: 0,
  guided: 0,
  practice: 0,
  mocks: 0,
  diagnostic: 0,
  cards: 0,
  attempts: 0,
  answers: 0,
};
const seen = new Set();

function solve(q) {
  if (q.type === "pairs") {
    return q.left.map((es) => q.right.indexOf(q.pairs.find((pair) => pair.es === es).en)).join("");
  }
  if (q.type === "sort") {
    return q.cards.map((card) => q.groups.findIndex((g) => g.items.includes(card))).join("");
  }
  if (q.tiles) {
    const used = new Set();
    return (q.turns || tilesFor(q.accepted[0]))
      .map((word) => {
        const index = q.tiles.findIndex((tile, i) => tile === word && !used.has(i));
        assert.ok(index >= 0, q.id);
        used.add(index);
        return index;
      })
      .join(",");
  }
  if (q.replacements) {
    const words = tilesFor(q.prompt);
    for (let i = 0; i < words.length; i++) {
      for (let j = i; j < Math.min(i + 4, words.length); j++) {
        for (const replacement of q.replacements) {
          const value = [i, j, replacement].join(":");
          if (check(q, value)) return value;
        }
      }
    }
    assert.fail("No playable repair for " + q.id);
  }
  return q.answer || q.accepted[0];
}

async function play(input, category) {
  const owner = student._id;
  let game = await start(input, owner, student);
  const initial = await owned(game.id, owner, student);
  assert.ok(game.questions.length);
  assert.equal(new Set(initial.issued).size, game.questions.length);
  for (const [index, q] of initial.questions.entries()) {
    const key = category + "/" + q.id;
    assert.ok(!seen.has(key), "Repeated before bank exhausted: " + key);
    seen.add(key);
    const visible = game.questions[index];
    assert.equal(visible.id, q.id);
    assert.ok(
      !visible.answer &&
        !visible.accepted &&
        !visible.feedback &&
        !visible.options?.some((o) => o.reason),
      key,
    );
    const value = solve(q);
    game = await saveAnswer(game.id, owner, student, { index, value, v: game.v, commit: true });
    assert.equal(game.answers[q.id], value, key);
    if (game.practice) assert.equal(game.corrections[q.id]?.correct, true, key);
    else assert.deepEqual(game.corrections, {});
  }
  const resumed = await owned(game.id, owner, student);
  assert.deepEqual(resumed.answers, game.answers);
  const result = await submit(game.id, owner, student, resumed.v);
  assert.equal(
    result.score.correct,
    input.mode === "paper" ? 20 : initial.questions.length,
    initial.title,
  );
  assert.equal(result.score.incorrect + result.score.blank, 0);
  assert.equal((await submit(game.id, owner, student, resumed.v)).v, result.v);
  counts.attempts++;
  counts.answers += game.questions.length;
  counts[category] += game.questions.length;
}

for (const { live } of Object.values(data.items)) {
  if (!live || live.kind === "route") continue;
  await db.remove("attempts", { owner: student._id });
  const pack = data.revisions.find((r) => r._id === live.hash).pack;
  if (live.kind === "paper") {
    await play({ mode: "paper", slug: live.slug, timed: true, minutes: 15 }, "mocks");
    continue;
  }
  const topic = live.id;
  for (const stage of [...difficulties, "selfTest"]) {
    const sets = pack.sets.filter((s) => s.stage === stage);
    const rounds = sets.length / (stage === "selfTest" ? 1 : 2);
    assert.ok(Number.isInteger(rounds) && rounds > 0, topic);
    for (let round = 0; round < rounds; round++)
      await play({ mode: "lesson", topic, stage }, "guided");
  }
  assert.ok(
    pack.questions.every((q) => seen.has("guided/" + q.id)),
    topic,
  );
  for (const format of Object.keys(formats)) {
    await db.remove("attempts", { owner: student._id });
    for (const stage of difficulties) {
      const rows = pack.questions.filter((q) => q.type === format && q.stage === stage);
      const rounds = usesPatterns(pack, format) ? roundCount(stage) : Math.ceil(rows.length / 10);
      const input = { mode: "focus", topic, stage, format };
      for (let round = 0; round < rounds; round++) await play(input, "practice");
      if (rounds) await assert.rejects(start(input, student._id, student), { status: 409 });
    }
  }
  counts.lessons++;
  if (counts.lessons % 10 === 0) console.log("Lessons completed", counts.lessons);
}
await db.remove("attempts", { owner: student._id });
for (const version of [data.diagnostic, ...data.fields.diagnostics]) {
  assert.ok(version.length);
  await play({ mode: "diagnostic" }, "diagnostic");
}
for (const deck of data.fields.vocabulary) {
  for (const card of deck.cards) {
    for (const state of ["save", "again", "known", "remove"]) {
      const result = await saveStudy(student, { action: "word", id: card.id, state });
      assert.equal(result.word, state === "remove" ? undefined : state);
    }
    counts.cards++;
  }
}
console.log(counts);
