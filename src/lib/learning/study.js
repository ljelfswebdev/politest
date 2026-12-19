import { dayKey, reviewQueue } from "./progress.js";
import { permitted } from "../billing/access.js";
import { RequestError } from "../request-error.js";
import { store, update } from "../db.js";
import { siteFields } from "../admin/site.js";
export const minuteChoices = [5, 10, 15, 20, 30];

export function report(history, now, zone) {
  const day = dayKey(now, zone);
  const monday = Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * 86400000;
  const start = dayKey(monday, "UTC"),
    past = dayKey(monday - 7 * 86400000, "UTC");
  const done = history.filter((a) => a.submitted && a.score?.total && a.localDay <= day);
  function week(rows) {
    const n = rows.reduce((x, r) => x + r.score.total, 0);
    return {
      sessions: rows.length,
      days: new Set(rows.map((r) => r.localDay)).size,
      minutes: Math.round(
        rows.reduce((x, a) => x + Math.max(0, Math.min(a.submitted - a.started, 3600000)), 0) /
          60000,
      ),
      accuracy: n
        ? Math.round((rows.reduce((x, r) => x + r.score.correct, 0) * 100) / n) + "%"
        : "—",
    };
  }
  const unique = new Map();
  for (const a of done
    .filter(
      (a) =>
        a.exam && a.mode === "paper" && !a.usedHints && !a.repeat && Number.isFinite(a.score.net),
    )
    .sort((a, b) => a.submitted - b.submitted)) {
    if (!unique.has(a.source))
      unique.set(a.source, {
        id: a._id,
        net: a.score.net,
        date: a.localDay,
        title: a.title,
        minutes: a.timed ? Math.round((a.deadline - a.started) / 60000) : 0,
      });
  }
  return {
    current: week(done.filter((a) => a.localDay >= start)),
    previous: week(done.filter((a) => a.localDay >= past && a.localDay < start)),
    mocks: [...unique.values()],
  };
}
export function dailyPlan(history, lessons, user, now) {
  const allowed = lessons.filter((l) => l.level === "Examen" && permitted(l, user));
  const byId = new Map(allowed.map((t) => [t.id, t]));
  const due = reviewQueue(history.filter((a) => permitted(a, user)))
    .filter((q) => q.due <= now && byId.has(q.topic))
    .sort((a, b) => b.count - a.count);
  const scores = new Map();
  const distinct = new Set();
  for (const a of history
    .filter((a) => a.submitted && !a.usedHints && permitted(a, user))
    .sort((a, b) => b.submitted - a.submitted)) {
    for (const r of a.results || []) {
      if (!byId.has(r.topic) || distinct.has(r.id) || r.open || r.blank) continue;
      distinct.add(r.id);
      const s = scores.get(r.topic) || { id: r.topic, count: 0, hits: 0 };
      s.count++;
      if (r.correct) s.hits++;
      scores.set(r.topic, s);
    }
  }
  const ranked = [...scores.values()]
    .filter((s) => s.count >= 5)
    .sort((a, b) => a.hits / a.count - b.hits / b.count);
  const priorities = [];
  function push(id, reason) {
    const item = byId.get(id);
    if (item && !priorities.some((a) => a.id === id))
      priorities.push({ id, title: item.title.es, slug: item.slug, reason });
  }
  if (due.length) push(due[0].topic, "due");
  for (const row of ranked)
    if (row.hits < row.count * 0.85 && priorities.length < 2) push(row.id, "weak");
  for (const t of [...allowed].sort(
    (a, b) => (scores.get(a.id)?.count || 0) - (scores.get(b.id)?.count || 0),
  ))
    push(t.id, "fresh");
  return {
    dueRule:
      due[0]?.objective && due[0].attempt
        ? {
            attempt: due[0].attempt,
            topic: due[0].topic,
            objective: due[0].objective,
            revision: byId.get(due[0].topic).hash,
          }
        : null,
    tasks: priorities.slice(0, 3),
    levels: ranked.map((s) => ({
      ...s,
      title: byId.get(s.id).title.es,
      slug: byId.get(s.id).slug,
    })),
    due: due.length,
  };
}
export async function saveStudy(user, body, now = Date.now()) {
  const fail = () => {
    throw new RequestError("Comprueba los datos de estudio.", 422);
  };
  const { action } = body;
  let note;
  if (action === "note") {
    if (
      typeof body.attempt !== "string" ||
      typeof body.question !== "string" ||
      typeof body.text !== "string" ||
      body.text.length > 600
    )
      fail();
    const a = await store().get("attempts", body.attempt);
    if (
      !a?.submitted ||
      a.owner !== user._id ||
      !permitted(a, user) ||
      !a.questions.some((q) => q.id === body.question)
    )
      fail();
    note = {
      attempt: a._id,
      question: body.question,
      text: body.text.trim(),
      access: a.access,
      created: now,
    };
  }
  if (action === "word") {
    const deck = (await siteFields()).vocabulary?.find((d) =>
      d.cards.some((c) => c.id === body.id),
    );
    if (
      !deck ||
      !permitted(deck, user) ||
      !["known", "again", "save", "remove"].includes(body.state)
    )
      fail();
  }
  const u = await update("users", user._id, (current) => {
    if (!current.active) fail();
    if (action === "weeklyGoal" && [1, 2, 3, 4, 5].includes(body.goal))
      return { ...current, weeklyReviews: body.goal };
    if (action === "minutes" && minuteChoices.includes(body.minutes))
      return { ...current, studyMinutes: body.minutes };
    if (action === "consent" && typeof body.allow === "boolean")
      return {
        ...current,
        remindersAt: body.allow ? current.remindersAt || now : null,
        remindersChanged: now,
      };
    if (action === "note" || action === "remove") {
      const items = (current.studyNotes || []).filter((n) => n.question !== body.question);
      if (note) items.unshift(note);
      if (items.length > 500) throw new RequestError("Elimina una nota para guardar otra.", 422);
      return { ...current, studyNotes: items };
    }
    if (action === "word") {
      const words = { ...current.words };
      if (body.state === "remove") delete words[body.id];
      else words[body.id] = body.state;
      return { ...current, words };
    }
    fail();
  });
  return { ok: true, word: action === "word" ? u.words?.[body.id] : undefined };
}
