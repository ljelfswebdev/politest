import { readFileSync } from "node:fs";
import { testStore } from "../tests/adapter.js";
import assert from "node:assert/strict";
import { validateBackup, restoreContent, exportContent } from "../src/lib/admin/backup.js";
import { snapshotData } from "../tests/fixtures.js";

const data = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], "utf8")) : snapshotData();
validateBackup(data);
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
    .concat(data.diagnostic, data.fields.demos.slice(0, 3))
    .map((q) => q.prompt.trim().toLowerCase());
  assert.equal(new Set(prompts).size, prompts.length, "Duplicate exam prompts");
  for (const q of data.diagnostic) assert.equal(data.items[q.topicId].live.access, "free");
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
