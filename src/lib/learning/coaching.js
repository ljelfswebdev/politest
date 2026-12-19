import { permitted } from "../billing/access.js";
import { dayKey } from "./progress.js";
import { examRoute } from "./exam.js";

const day = 86400000;

export function weekOf(now, zone) {
  const date = Date.parse(dayKey(now, zone));
  return dayKey(date - ((new Date(date).getUTCDay() + 6) % 7) * day, "UTC");
}

// The shared paper changes at midnight on Monday in Madrid, independent of the learner's zone.
export function weeklyPaper(papers, now) {
  const week = weekOf(now);
  const free = papers
    .filter((p) => p.access === "free" && p.routes.includes(examRoute))
    .sort((a, b) => a.id.localeCompare(b.id));
  const index = Math.floor(Date.parse(week) / (7 * day));
  return { week, paper: free[index % free.length], index };
}

export function weeklyPlan(history, papers, user, now) {
  const since = weekOf(now, user.zone);
  const allowed = papers.filter((p) => permitted(p, user));
  const done = history
    .filter((a) => a.submitted && a.submitted <= now && permitted(a, user))
    .sort((a, b) => a.submitted - b.submitted);
  const thisWeek = (a) => dayKey(a.submitted, user.zone) >= since;
  const reviews = done.filter(
    (a) =>
      thisWeek(a) &&
      a.practice &&
      a.score?.total >= 5 &&
      !a.score.blank &&
      ["retry", "mixed", "quick", "lesson", "focus"].includes(a.mode),
  );
  const first = new Map();
  for (const a of done) {
    if (a.mode === "paper" && a.exam && !first.has(a.source)) first.set(a.source, a);
  }
  const fresh = allowed.find((p) => !history.some((a) => a.mode === "paper" && a.source === p.id));
  const completed = [...first.values()].some(
    (a) => thisWeek(a) && !a.usedHints && !a.repeat && a.score?.blank < a.score?.total,
  );
  const { week, paper, index } = weeklyPaper(papers, now);
  const entries = paper
    ? done.filter((a) => a.challenge === week && a.revision === paper.hash && a.mode === "paper")
    : [];
  const pending =
    paper &&
    history.find(
      (a) => a.challenge === week && a.revision === paper.hash && !a.submitted && a.deadline > now,
    );
  const best = entries.sort((a, b) => b.score.net - a.score.net)[0];
  return { since, reviews: reviews.length, fresh, completed, week, paper, index, pending, best };
}

// Rank a topic using all its attempted questions, then select its most frequently missed objective.
export function rankedErrors(results, lessons, user) {
  const byTopic = new Map();
  for (const r of results) {
    if (r.blank || r.open || r.correct == null) continue;
    const lesson = lessons.find((t) => t.id === r.topic);
    if (!lesson || !permitted(lesson, user)) continue;
    const row = byTopic.get(r.topic) || {
      lesson,
      total: 0,
      misses: 0,
      unaided: 0,
      rules: new Map(),
    };
    row.total++;
    if (!r.correct) {
      row.misses++;
      if (!r.assisted) row.unaided++;
      const rule = row.rules.get(r.key) || { item: r, count: 0, unaided: 0 };
      if (r.id < rule.item.id) rule.item = r;
      rule.count++;
      if (!r.assisted) rule.unaided++;
      row.rules.set(r.key, rule);
    }
    byTopic.set(r.topic, row);
  }
  return [...byTopic.values()]
    .filter((row) => row.misses)
    .map(({ rules, ...row }) => ({
      ...row,
      item: [...rules.values()].sort(
        (a, b) =>
          b.unaided - a.unaided || b.count - a.count || a.item.key.localeCompare(b.item.key),
      )[0].item,
    }))
    .sort(
      (a, b) =>
        b.unaided - a.unaided ||
        b.misses - a.misses ||
        b.misses / b.total - a.misses / a.total ||
        a.lesson.id.localeCompare(b.lesson.id),
    );
}

export function retryPool(pack, objective) {
  if (!objective || !Object.hasOwn(pack.topic.objectives, objective)) return [];
  const prompts = new Set();
  return pack.questions.filter((q) => {
    if (
      q.stage === "selfTest" ||
      q.objective !== objective ||
      q.type !== "single" ||
      prompts.has(q.prompt)
    )
      return false;
    prompts.add(q.prompt);
    return true;
  });
}
