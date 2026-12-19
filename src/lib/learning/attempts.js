import { examRoute, examScore, scoredQuestions } from "./exam.js";
import { retryPool, weeklyPaper } from "./coaching.js";
import { practiceSet, sessionLength, usesPatterns } from "./practice-bank.js";
import { randomUUID, randomInt } from "node:crypto";
import { store, conflict, update } from "../db.js";
import { RequestError } from "../request-error.js";
import { readPublished, revision } from "../admin/catalogue.js";
import { applyChange, marks, check, project, openTask } from "./assessment.js";
import { permitted } from "../billing/access.js";
import { linkedBlock } from "./anchors.js";
import { answered, formats, tilesFor } from "./exercises.js";
import { siteDocument } from "../admin/site.js";
import { stages, routeName } from "./constants.js";
import { reviewQueue, dayKey } from "./progress.js";
const fail = (msg = "Ejercicio no disponible.", status = 404) => {
  throw new RequestError(msg, status);
};
function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function freeze(q) {
  if (q.type === "pairs") {
    const left = shuffle(q.pairs.map((p) => p.es));
    const right = shuffle(q.pairs.map((p) => p.en));
    if (left.every((es, i) => q.pairs.find((p) => p.es === es).en === right[i]))
      right.push(right.shift());
    return { ...q, left, right };
  }
  if (q.type === "sort")
    return {
      ...q,
      labels: q.groups.map((g) => g.label),
      cards: shuffle(q.groups.flatMap((g) => g.items)),
    };
  if (q.replacements) return { ...q, replacements: shuffle(q.replacements) };
  if (q.type === "arrange" || q.type === "dialogue") {
    const sequence = q.turns || tilesFor(q.accepted[0]);
    const tiles = shuffle([...sequence, ...(q.decoys || [])]);
    if (sequence.every((word, i) => word === tiles[i])) tiles.push(tiles.shift());
    return { ...q, tiles, slots: sequence.length };
  }
  if (!q.options) return q;
  let answer;
  const options = shuffle(q.options).map((o) => {
    const id = randomUUID();
    if (o.id === q.answer) answer = id;
    return { ...o, id };
  });
  return { ...q, options, answer };
}
export function history(owner) {
  return owner
    ? store().list("attempts", { owner }, "started", 10000, {
        questions: 0,
        answers: 0,
        checked: 0,
        flags: 0,
      })
    : [];
}
export async function start(input, owner, user) {
  const [{ lessons, papers, profiles, settings }, previous] = await Promise.all([
    readPublished(),
    history(owner),
  ]);
  let route = profiles.length === 1 ? profiles[0].id : user?.route || "unknown",
    exam,
    cumulative,
    topic,
    stage,
    part = 0,
    run = randomUUID(),
    title,
    source,
    questions,
    deadline,
    hash,
    minutes,
    access = "free";
  const { mode } = input;
  let challenge;
  if (input.challenge !== undefined) {
    const { week, paper } = weeklyPaper(papers, Date.now());
    if (
      user?.role !== "student" ||
      user._id !== owner ||
      !settings.studio?.weeklyChallenge ||
      mode !== "paper" ||
      !paper ||
      paper.slug !== input.slug ||
      input.challenge !== week ||
      input.timed !== true ||
      input.minutes !== 20
    )
      fail();
    const pending = previous.find(
      (a) =>
        a.challenge === week &&
        a.revision === paper.hash &&
        !a.submitted &&
        a.deadline > Date.now(),
    );
    if (pending) return project(await owned(pending._id, owner, user));
    challenge = week;
  }
  let examDate = user?.examDate || "";
  const allowed = lessons.filter((l) => permitted(l, user));
  if (mode === "diagnostic") {
    route =
      profiles.length === 1
        ? profiles[0].id
        : profiles.find((r) => r.id === input.route)?.id || "unknown";
    examDate =
      /^\d{4}-\d{2}-\d{2}$/.test(input.date) && !isNaN(Date.parse(input.date)) ? input.date : "";
    if (user) await update("users", owner, (u) => ({ ...u, route, examDate }));
    title = settings.diagnosticPage.label;
    source = "diagnostic";
    const site = await siteDocument();
    hash = "v" + site.v;
    const versions = [site.diagnostic, ...(site.fields.diagnostics || [])];
    const selected =
      versions[previous.filter((a) => a.mode === "diagnostic").length % versions.length];
    questions = selected.map((q) => ({
      ...q,
      group: lessons.find((t) => t.id === q.topicId)?.title.es,
      slug: allowed.find((t) => t.id === q.topicId)?.slug,
      block: linkedBlock(q),
    }));
  } else if (mode === "offline") {
    if (!user || user._id !== owner) fail("Inicia sesión.", 401);
    const t = allowed.find((x) => x.id === input.topic && x.access === "free");
    if (!t) fail();
    const pack = await revision(t.hash);
    const seen = new Set(previous.flatMap((a) => a.issued || []));
    questions = shuffle(pack.questions.filter((q) => q.type === "single" && q.stage !== "selfTest"))
      .sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)))
      .slice(0, 10)
      .map((q) => ({ ...q, topicId: t.id, slug: t.slug, block: linkedBlock(q) }));
    if (!questions.length) fail();
    source = t.id;
    topic = t.id;
    title = t.title.en;
    hash = t.hash;
  } else if (mode === "saved") {
    if (!user || user._id !== owner) fail("Inicia sesión.", 401);
    const notes = (user.studyNotes || [])
      .filter((n) => permitted(n, user))
      .filter((n) => !input.question || n.question === input.question);
    const saved = await Promise.all(
      shuffle(notes)
        .slice(0, [5, 10, 20].includes(input.count) ? input.count : 10)
        .map(async (n) => {
          const a = await store().get("attempts", n.attempt);
          if (!a?.submitted || a.owner !== owner || !permitted(a, user)) return null;
          if (a.access === "plus") access = "plus";
          const q = a.questions.find((x) => x.id === n.question);
          if (!q) return null;
          return q;
        }),
    );
    questions = saved.filter(Boolean);
    if (!questions.length) fail("No hay preguntas guardadas disponibles.", 422);
    title = settings.studio?.saved || "Guardadas";
    source = "saved";
  } else if (mode === "paper") {
    const p = papers.find((p) => p.slug === input.slug);
    if (!p) fail();
    if (!permitted(p, user)) fail("Necesitas Plus para este simulacro.", 403);
    const paper = await revision(p.hash);
    source = p.id;
    hash = p.hash;
    route = paper.route;
    title = routeName(route, profiles) + " · " + paper.title;
    access = p.access;
    minutes = paper.minutes;
    questions = paper.questions;
    if (route === examRoute) {
      exam = { annulled: paper.annulled || 0 };
      // Resolve only public lesson references. Never give out restricted content.
      questions = questions.map((q) => {
        const [slug, block] = q.anchor?.split("#") || [];
        const topic = lessons.find((l) => l.slug === slug);
        return topic
          ? { ...q, ...(permitted(topic, user) ? { slug, block } : {}), topicId: topic.id }
          : q;
      });
      if (input.minutes === 15 || input.minutes === 20) minutes = input.minutes;
    }
    if (input.timed === true) deadline = Date.now() + minutes * 60000;
  } else if (mode === "lesson") {
    const t = lessons.find((l) => l.id === input.topic);
    if (!t || !Object.hasOwn(stages, input.stage)) fail();
    if (!permitted(t, user)) fail("Necesitas Plus para este tema.", 403);
    access = t.access;
    topic = t.id;
    source = t.id;
    hash = t.hash;
    stage = input.stage;
    if (input.previous) {
      const prior = previous.find(
        (a) =>
          a._id === input.previous &&
          a.submitted &&
          a.topic === topic &&
          a.stage === stage &&
          a.mode === "lesson" &&
          permitted(a, user) &&
          a.part === 0 &&
          a.score?.total === 5 &&
          stage !== "selfTest",
      );
      if (!prior) fail();
      const second = previous.find((a) => a.part === 1 && a.run === prior.run);
      if (second) return project(await owned(second._id, owner, user));
      hash = prior.revision;
      part = 1;
      run = prior.run;
    }
    const pack = await revision(hash);
    const sets = pack.sets.filter((s) => s.stage === stage);
    const series = previous.filter(
      (a) => a.source === source && a.stage === stage && a.revision === hash && a.part === 0,
    );
    const size = stage === "selfTest" ? 1 : 2;
    const offset = part
      ? series.find((a) => a.run === run).offset
      : (series.length * size) % sets.length;
    // A new level plays both editorial blocks together. Keep old half-finished
    // attempts resumable on the exact revision on which the student started.
    const ids = sets.slice(offset + part, offset + size).flatMap((set) => set.questionIds);
    title = t.title.en + " · " + stages[stage] + (part ? " · 2/2" : "");
    questions = ids.map((id) => {
      const q = pack.questions.find((q) => q.id === id);
      return {
        ...q,
        topicId: topic,
        slug: t.slug,
        hint: t.level === "Examen" ? pack.topic.summary : pack.topic.objectives[q.objective].es,
        block: linkedBlock({ ...q, topicId: topic }),
        offset,
      };
    });
    if (stage === "selfTest" && t.level === "Examen") {
      // Use the learner's actual study order, including mistakes due for review.
      const completed = new Set(
        previous
          .filter((a) => a.submitted && ["lesson", "focus"].includes(a.mode))
          .map((a) => a.topic),
      );
      const due = new Set(
        reviewQueue(previous)
          .filter((r) => r.due <= Date.now())
          .map((r) => r.topic),
      );
      const topics = shuffle(
        allowed.filter((l) => l.level === "Examen" && l.id !== topic && completed.has(l.id)),
      )
        .sort((a, b) => Number(due.has(b.id)) - Number(due.has(a.id)))
        .slice(0, 4);
      if (topics.length) {
        const seen = new Set(previous.flatMap((a) => a.issued || []));
        const extra = await Promise.all(
          topics.map(async (l) => {
            const pack = await revision(l.hash);
            return shuffle(pack.questions.filter((q) => q.stage !== "selfTest"))
              .sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)))
              .map((q) => ({ ...q, slug: l.slug, topicId: l.id, block: linkedBlock(q) }));
          }),
        );
        const prior = Array.from(
          { length: 4 },
          (_, i) => extra[i % topics.length][Math.floor(i / topics.length)],
        );
        if (topics.some((l) => l.access === "plus")) access = "plus";
        questions = shuffle([...shuffle(questions).slice(0, 6), ...prior]);
        cumulative = true;
        title = t.title.en + " · " + settings.exam.player.cumulative;
      }
    }
  } else if (mode === "retry" && input.count !== undefined) {
    const t = allowed.find((l) => l.id === input.topic);
    if (
      !settings.studio?.retryFive ||
      !t ||
      t.hash !== input.revision ||
      ![1, 5].includes(input.count) ||
      (input.format !== undefined && (input.format !== "arrange" || input.count !== 5))
    )
      fail();
    const origin = previous.find(
      (a) => a._id === input.attempt && a.submitted && permitted(a, user),
    );
    const matched = origin?.results.find(
      (r) =>
        r.topic === t.id &&
        r.objective === input.objective &&
        (input.count === 1 ? !!origin.challenge : r.correct === false && !r.blank),
    );
    if (!matched) fail();
    const pack = await revision(t.hash);
    const seen = new Set(previous.flatMap((a) => a.issued || []));
    const preferNew = (qs) =>
      shuffle(qs).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
    const pool = retryPool(pack, input.objective);
    if (pool.length < input.count) fail();
    questions = preferNew(pool).slice(0, input.count);
    if (input.count === 1 && seen.has(questions[0].id)) fail();
    if (input.format === "arrange") {
      if (!usesPatterns(pack, "arrange")) fail();
      const tiles = practiceSet(pack, "arrange", "easy", previous, settings).filter(
        (q) => q.objective === input.objective,
      );
      if (!tiles.length) fail();
      questions = [preferNew(tiles)[0], ...questions.slice(0, 4)];
    }
    questions = questions.map((q) => ({
      ...q,
      topicId: t.id,
      slug: t.slug,
      block: linkedBlock(q),
    }));
    topic = t.id;
    access = t.access;
    hash = t.hash;
    source = "retry";
    title =
      t.title.es +
      " · " +
      (input.count === 1 ? settings.studio.oneMore : settings.studio.reviewNow);
  } else if (mode === "focus" && input.topic) {
    const t = lessons.find((l) => l.id === input.topic);
    if (
      !t ||
      !["easy", "medium", "hard"].includes(input.stage) ||
      !Object.hasOwn(formats, input.format)
    )
      fail();
    if (!permitted(t, user)) fail("Necesitas Plus para este tema.", 403);
    topic = t.id;
    stage = input.stage;
    access = t.access;
    hash = t.hash;
    const pack = await revision(hash);
    const past = previous.filter((a) => a.revision === hash && a.mode === "focus");
    const generated = usesPatterns(pack, input.format);
    const pool = generated
      ? practiceSet(pack, input.format, stage, past, settings)
      : shuffle(
          [...pack.questions, ...(pack.drills || [])].filter(
            (q) => q.type === input.format && q.stage === stage,
          ),
        );
    if (pool.length < 7) fail("Este ejercicio no tiene suficientes preguntas.");
    const used = new Set(past.flatMap((a) => a.issued || a.results?.map((q) => q.id) || []));
    if (!input.replay && pool.every((q) => used.has(q.id)))
      fail("Ya has visto todas las series. Vuelve al tema y elige Repasar para repetirlas.", 409);
    if (!generated) {
      const issued = new Set(previous.flatMap((a) => a.issued || []));
      // Exhaust this format before repeating, even if a question appeared in a guided lesson.
      const priority = (q) => 2 * Number(used.has(q.id)) + Number(issued.has(q.id));
      pool.sort((a, b) => priority(a) - priority(b));
    }
    questions = shuffle(pool.slice(0, sessionLength)).map((q) => ({
      ...q,
      topicId: topic,
      slug: t.slug,
      block: linkedBlock({ ...q, topicId: topic }),
      hint:
        pack.patterns || t.level === "Examen"
          ? pack.topic.summary || pack.topic.blocks.find((b) => b.kind === "form").rows[0].es
          : pack.topic.objectives[q.objective].es,
    }));
    source = "focus-" + input.format;
    title = t.title.en + " · " + formats[input.format] + " · " + stages[stage];
  } else if (["mixed", "quick", "retry", "focus"].includes(mode)) {
    if (mode === "focus" && input.stage) fail();
    const custom = mode === "mixed" && route === examRoute;
    if (custom && input.filter && !["unseen", "errors", "bookmarks"].includes(input.filter))
      fail("Filtro no válido.", 422);
    if (custom && input.count !== undefined && ![5, 10, 20].includes(input.count))
      fail("Número de preguntas no válido.", 422);
    if (custom && input.topic && !lessons.some((t) => t.id === input.topic && t.level === "Examen"))
      fail();
    if (custom && input.difficulty && !["easy", "medium", "hard"].includes(input.difficulty))
      fail();
    const count = custom ? input.count || 10 : 10;
    const queue = reviewQueue(previous);
    const pool = input.topic
      ? allowed.filter((t) => t.id === input.topic)
      : allowed.filter(
          (t) =>
            (route === "unknown" || t.routes.includes(route)) &&
            (route !== examRoute || mode === "focus" || t.level === "Examen"),
        );
    if (!pool.length && input.topic && lessons.some((t) => t.id === input.topic))
      fail("Necesitas Plus para este tema.", 403);
    if (!pool.length) fail();
    const dueTopics = new Set(queue.filter((q) => q.due <= Date.now()).map((q) => q.topic));
    const studied = new Set(previous.filter((a) => a.submitted).map((a) => a.topic));
    const priority = (t) =>
      mode === "quick" || (mode === "mixed" && route === examRoute)
        ? 2 * Number(dueTopics.has(t.id)) + Number(studied.has(t.id))
        : 0;
    const subset = shuffle(pool)
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, custom ? 30 : 10);
    const packs = await Promise.all(subset.map((t) => revision(t.hash)));
    const seen = new Set(previous.flatMap((p) => p.issued || p.results?.map((r) => r.id) || []));
    const due = new Set(queue.filter((r) => r.due <= Date.now()).map((r) => r.key));
    const rank = (q) =>
      ((mode === "quick" || (mode === "mixed" && route === examRoute)) &&
      due.has(q.topicId + "/" + q.objective)
        ? 0
        : 2) + Number(seen.has(q.id));
    let candidates = packs.flatMap((p) =>
      p.questions
        .filter(
          (q) =>
            q.stage !== "selfTest" &&
            (!custom || !input.difficulty || q.stage === input.difficulty),
        )
        .map((q) => ({
          ...q,
          topicId: p.topic.id,
          slug: p.topic.slug,
          block: linkedBlock({ ...q, topicId: p.topic.id }),
        })),
    );
    if (mode === "retry" && input.objective)
      candidates = candidates.filter((q) => q.objective === input.objective);
    if (mode === "focus") {
      if (!Object.hasOwn(formats, input.format)) fail();
      candidates = candidates.filter((q) => q.type === input.format);
    }
    if (custom && input.filter === "unseen") candidates = candidates.filter((q) => !seen.has(q.id));
    if (custom && input.filter === "errors") {
      const mistakes = new Set(queue.map((q) => q.key));
      candidates = candidates.filter((q) => mistakes.has(q.topicId + "/" + q.objective));
    }
    if (custom && input.filter === "bookmarks")
      candidates = candidates.filter((q) => user?.bookmarks?.includes(q.topicId));
    if (!candidates.length) fail("No hay ejercicios disponibles de este tipo.");
    const signatures = new Set();
    const ranked = shuffle(candidates)
      .sort((a, b) => rank(a) - rank(b))
      .filter((q) => {
        // Directions for a matching or grouping activity can be identical.
        // Compare the actual cards in those cases.
        const signature = JSON.stringify(q.pairs || q.groups || q.turns || q.prompt).toLowerCase();
        if (signatures.has(signature)) return false;
        signatures.add(signature);
        return true;
      });
    if (!custom && ranked.length < 7) fail("Este ejercicio no tiene suficientes preguntas.");
    if (mode === "mixed" && route === examRoute) {
      // Cycle through subjects, with previously studied topics and outstanding errors first.
      if (input.filter === "unseen" && ranked.length < count)
        fail(
          "Quedan " +
            ranked.length +
            " preguntas nuevas. Elige una serie más corta o cambia el filtro.",
          422,
        );
      questions = [];
      for (const repeat of [false, true]) {
        const bucket = ranked.filter((q) => seen.has(q.id) === repeat);
        const groups = [...Map.groupBy(bucket, (q) => q.topicId).values()];
        const target = Math.min(count, questions.length + bucket.length);
        while (questions.length < target)
          for (const group of groups) {
            if (group.length && questions.length < target) questions.push(group.shift());
          }
      }
      cumulative = true;
    } else if (mode === "mixed") {
      // Spread formats over the session, keeping unseen exercises first within each bucket.
      const buckets = new Map();
      for (const q of ranked) {
        if (!buckets.has(q.type)) buckets.set(q.type, []);
        buckets.get(q.type).push(q);
      }
      questions = [];
      while (questions.length < Math.min(10, ranked.length)) {
        for (const bucket of buckets.values())
          if (bucket.length && questions.length < 10) questions.push(bucket.shift());
      }
    } else {
      questions = ranked.slice(0, mode === "quick" ? 7 : sessionLength);
    }
    access = questions.some((q) => pool.find((p) => p.id === q.topicId).access === "plus")
      ? "plus"
      : "free";
    source = mode === "focus" ? mode + "-" + input.format : mode;
    title = {
      focus: formats[input.format],
      mixed: "Práctica mixta",
      quick: "Repaso rápido",
      retry: "Repaso del tema",
    }[mode];
  } else fail();
  const now = Date.now();
  const seen = new Set(
    previous
      .filter((p) => mode !== "focus" || !hash || p.revision === hash)
      .flatMap((p) => p.issued || p.results?.map((r) => r.id) || []),
  );
  const a = {
    _id: randomUUID(),
    owner,
    challenge,
    exam,
    cumulative,
    format: mode === "focus" ? input.format : undefined,
    slug: mode === "paper" ? input.slug : undefined,
    route,
    examDate,
    mode,
    access,
    title,
    source,
    topic,
    stage,
    part,
    offset: questions[0].offset || 0,
    run,
    revision: hash,
    issued: questions.map((q) => q.id),
    repeat: questions.some((q) => seen.has(q.id)) || input.replay === true,
    started: now,
    deadline: deadline || null,
    timed: !!deadline,
    practice:
      mode !== "paper" &&
      mode !== "offline" &&
      mode !== "diagnostic" &&
      stage !== "selfTest" &&
      !(["mixed", "focus", "quick", "saved"].includes(mode) && input.feedback === "end"),
    questions: questions.map(freeze),
    answers: {},
    assisted: {},
    flags: {},
    checked: {},
    index: 0,
    submitted: null,
    ...(!user ? { expireAt: new Date(now + 30 * 86400000) } : {}),
  };
  return project(await store().save("attempts", a));
}
export async function owned(id, owner, user) {
  const a = owner && (await store().get("attempts", id));
  if (!a || a.owner !== owner) fail("No se encuentra este intento.");
  if (!a.submitted && !permitted(a, user))
    fail("Tu borrador está guardado. Reactiva Plus para continuar.", 403);
  return a;
}
export async function saveAnswer(id, owner, user, input) {
  const a = await owned(id, owner, user);
  if (a.submitted || (a.deadline && Date.now() >= a.deadline))
    return project(await submit(id, owner, user));
  if (input.request && input.request === a.lastRequest) return project(a);
  if (input.v !== a.v) conflict();
  if (typeof input.request === "string" && input.request.length <= 50)
    a.lastRequest = input.request;
  a.lastActive = Date.now();
  return project(await store().save("attempts", applyChange(a, input), a.v));
}
export async function importWorksheet(user, input) {
  if (!user || typeof input?.id !== "string" || !Array.isArray(input.answers)) fail();
  const a = await owned(input.id, user._id, user);
  if (a.mode !== "offline" || a.access !== "free") fail();
  if (a.submitted) return { id: a._id };
  if (a.v !== input.version) conflict();
  if (
    input.answers.length !== a.questions.length ||
    !input.answers.every(
      (value, i) => typeof value === "string" && a.questions[i].options.some((o) => o.id === value),
    )
  ) {
    fail("Revisa las respuestas.", 422);
  }
  const answers = Object.fromEntries(a.questions.map((q, i) => [q.id, input.answers[i]]));
  await finishAttempt(a._id, user._id, user, a.v, answers);
  return { id: a._id };
}

export async function submit(id, owner, user, expected) {
  return finishAttempt(id, owner, user, expected);
}

async function finishAttempt(id, owner, user, expected, worksheetAnswers) {
  return update("attempts", id, (a) => {
    if (!owner || a.owner !== owner) fail();
    if (a.submitted) return null;
    if (!permitted(a, user)) fail("Acceso restringido.", 403);
    const now = Date.now();
    if (expected !== undefined && expected !== a.v && (!a.deadline || a.deadline > now)) conflict();
    if (worksheetAnswers) a.answers = worksheetAnswers;
    a.submitted = Math.min(now, a.deadline || now);
    a.localDay = dayKey(a.submitted, user?.zone);
    const scored = a.exam ? scoredQuestions(a.questions, a.exam.annulled) : a.questions;
    a.score = marks(scored, a.answers);
    if (a.exam) Object.assign(a.score, examScore(a.score.correct, a.score.incorrect));
    a.results = scored.map((q) => ({
      key: (q.topicId || a.source) + "/" + (q.objective || q.group),
      id: q.id,
      topic: q.topicId,
      slug: q.slug,
      block: q.block,
      objective: q.objective,
      label: q.group || q.hint || q.slug,
      blank: !answered(q, a.answers[q.id]),
      assisted: !!a.assisted[q.id],
      correct: check(q, a.answers[q.id]),
      open: openTask(q),
    }));
    a.usedHints = Object.keys(a.assisted).length > 0;
    return a;
  });
}
