import { start, owned, saveAnswer, submit } from "../src/lib/learning/attempts.js";
import { auditQuestions } from "../src/lib/admin/quality.js";
import { readFileSync } from "node:fs";
import { testStore } from "../tests/adapter.js";
import assert from "node:assert/strict";
import { validateBackup, restoreContent, exportContent } from "../src/lib/admin/backup.js";
import { snapshotData } from "../tests/fixtures.js";

const data = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : snapshotData();
const items = validateBackup(data);
if (data.fields.studio)
  console.log(
    "Cross-bank checks",
    auditQuestions(
      data.revisions.filter((r) => items[r.key]?.live?.hash === r._id).map((r) => r.pack),
      data,
    ),
  );
globalThis.__politestTestAdapter = testStore({ empty: true });
await restoreContent(data);
const check = await exportContent({ role: "admin" });
assert.deepEqual(check.fields, data.fields);
assert.deepEqual(check.diagnostic, data.diagnostic);
assert.deepEqual(
  new Map(check.revisions.map((r) => [r._id, r.pack])),
  new Map(data.revisions.map((r) => [r._id, r.pack])),
);
assert.deepEqual(check.posts.map((p) => p._id).sort(), data.posts.map((p) => p._id).sort());
if (data.fields.exam) {
  const lessons = data.revisions.map((r) => r.pack).filter((p) => p.topic?.level === "Examen");
  const papers = data.revisions.map((r) => r.pack).filter((p) => p.kind === "paper");
  const prompts = [...lessons, ...papers]
    .flatMap((p) => p.questions)
    .concat(data.diagnostic, (data.fields.diagnostics || []).flat(), data.fields.demos.slice(0, 3))
    .map((q) => q.prompt.trim().toLowerCase());
  assert.equal(new Set(prompts).size, prompts.length, "Duplicate exam prompts");
  for (const q of data.diagnostic) assert.equal(data.items[q.topicId].live.access, "free");
  if (data.fields.studio) {
    // Attempt every mock through the real, randomised student flow in isolated memory.
    for (const p of papers) {
      const owner = "check-" + p.id;
      const learner = { _id: owner, active: true, role: "student", tierOverride: "plus" };
      let game = await start({ mode: "paper", slug: p.slug }, owner, learner);
      const original = await owned(game.id, owner, learner);
      assert.equal(game.questions.length, 21);
      for (const [index, q] of p.questions.entries()) {
        const publicRow = game.questions[index];
        assert.ok(!publicRow.answer && !publicRow.feedback && !publicRow.group);
        assert.equal(publicRow.options.length, 4);
        assert.ok(publicRow.options.every((o) => !o.reason));
        const solution = q.options.find((o) => o.id === q.answer);
        const choice = publicRow.options.find((o) => o.text === solution.text);
        assert.ok(choice && choice.id === original.questions[index].answer);
        game = await saveAnswer(game.id, owner, learner, { index, v: game.v, value: choice.id });
      }
      const result = await submit(game.id, owner, learner, game.v);
      assert.equal(result.score.net, 20, p.slug);
      assert.equal(result.results.length, 20);
    }
    console.log("All shuffled mocks scored 20/20 with the keyed answers", papers.length);
  }
  console.log(
    "Round trip OK",
    lessons.length,
    "exam units",
    papers.length,
    "mocks",
    prompts.length,
    "unique prompts",
  );
}
console.log(
  process.argv[2] || process.env.POLITEST_TEST_SNAPSHOT
    ? "Validated external content export"
    : "Validated synthetic test data",
  data.revisions.length,
  "revisions",
  data.posts.length,
  "posts",
);
