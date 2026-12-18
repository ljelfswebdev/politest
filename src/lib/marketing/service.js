import { brand } from "../brand.js";
import { siteOrigin } from "../site-origin.js";
import { randomUUID } from "node:crypto";
import { store, conflict } from "../db.js";
import { siteFields } from "../admin/site.js";
import { authorize, catalogue, revision } from "../admin/catalogue.js";
import { validateDraft, fingerprint } from "../admin/quality.js";
import { savePost } from "../blog/posts.js";
import { slugify } from "../blog/shared.js";
import { mailProvider } from "../mail.js";
import {
  active,
  collection,
  check,
  configure,
  control,
  counters,
  connections,
  periods,
  line,
  text,
} from "./control.js";
import { saveLead } from "./records.js";
import { suggest } from "./assistant.js";
import { sendTest, sendReminders } from "./reminders.js";
import { totals } from "./events.js";

const kinds = ["social", "article", "email"];
const formats = ["quiz", "reel", "post"];
function sourceLink(input) {
  const link = line(input, 550);
  if (link) {
    check(URL.canParse(link), "Revisa la fuente.");
    const url = new URL(link);
    check(url.protocol === "https:" && !url.username && !url.password, "Revisa la fuente.");
  }
  return link;
}
export async function documents(env) {
  const [fields, custom] = await Promise.all([
    siteFields(),
    store().list(collection("drafts", env), {}, "updated", 0),
  ]);
  const rows = new Map(
    (fields.campaign || []).map((d) => [
      d.id,
      { ...d, source: fields.requirements?.source || "", v: 0, state: "draft" },
    ]),
  );
  for (const doc of custom) rows.set(doc.id, doc);
  return [...rows.values()];
}

export async function asset(user, id, env = process.env) {
  authorize(user, "settings");
  const doc = (await documents(env)).find((x) => x.id === id);
  check(doc?.kind === "social", "Recurso no disponible.", 404);
  return doc;
}

export async function dashboard(user, env = process.env, now = Date.now()) {
  authorize(user, "settings");
  const [docs, settings, leads, runs, signals] = await Promise.all([
    documents(env),
    control(env),
    store().list(collection("leads", env), {}, "updated", 0),
    store().list(collection("jobs", env), {}, "created", 45),
    store().list(collection("signals", env), {}, "created", 0, {
      source: 1,
      campaign: 1,
      event: 1,
      created: 1,
    }),
  ]);
  const { revision, focus, daily, monthly, paused, enabled, articles } = settings;
  return {
    docs,
    leads,
    runs,
    stats: totals(signals.filter((x) => x.created >= now - 30 * 86400000)),
    settings: { revision, focus, daily, monthly, paused, enabled, articles },
    usage: counters(settings, now),
    ready: {
      ...connections(env),
      mail: active(settings, env) && !!mailProvider(env),
      reminders: active(settings, env) && env.POLITEST_REMINDERS === "enabled",
    },
    origin: siteOrigin(env),
  };
}

async function validateSocial(doc) {
  const index = await catalogue();
  const live = Object.values(index.items)
    .map((i) => i.live)
    .filter((d) => d && ["paper", "lesson"].includes(d.kind));
  const key = fingerprint(doc.card);
  for (let i = 0; i < live.length; i += 12) {
    const packs = await Promise.all(live.slice(i, i + 12).map((d) => revision(d.hash)));
    check(
      !packs.some((p) => p.questions.some((q) => fingerprint(q.prompt) === key)),
      "Este enunciado pertenece al curso.",
    );
  }
  const { demos = [], diagnostics = [] } = await siteFields();
  const { diagnostic } = await store().get("site", "main");
  check(
    ![...demos, ...diagnostics.flat(), ...diagnostic].some((q) => fingerprint(q.prompt) === key),
    "Este enunciado pertenece al diagnóstico.",
  );
}

async function save(actor, input, env, now) {
  const docs = await documents(env);
  const old = docs.find((x) => x.id === input.id);
  if ((input.id && !old) || input.version !== (old?.v ?? 0)) conflict();
  const action = input.action;
  const id = old?.id || randomUUID();
  const history = old?.history || [];
  let doc;
  if (action === "save") {
    const { title, body, kind, link, design, card, options, answer, explanation, altText } = input;
    check(!old || old.kind === kind);
    doc = {
      id,
      kind,
      title,
      body,
      link,
      source: sourceLink(input.source),
      summary: text(input.summary, 700),
      scheduled: line(input.scheduled, 10),
      state: "draft",
    };
    if (doc.scheduled)
      check(
        /^20\d\d-\d\d-\d\d$/.test(doc.scheduled) &&
          Number.isFinite(Date.parse(doc.scheduled)) &&
          new Date(doc.scheduled).toISOString().startsWith(doc.scheduled),
      );
    if (kind === "social") {
      Object.assign(doc, { design, card, options, answer, explanation, altText });
      if (old?.day) doc.day = old.day;
    }
    validateDraft(doc);
    const key = fingerprint(kind === "social" ? card : title);
    check(
      !docs.some(
        (d) =>
          d.id !== id &&
          d.kind === kind &&
          fingerprint(kind === "social" ? d.card : d.title) === key,
      ),
      "Ya existe este contenido.",
      409,
    );
    if (kind === "social") await validateSocial(doc);
  } else {
    check(!!old, "Borrador no disponible.", 404);
    validateDraft(old);
    if (action === "approve") {
      check(old.state === "draft", "Revisa el estado.", 409);
      if (
        /\b(?:BOE|convocatoria|oficial|reserva|penalizaci[oó]n|m[ií]nimo|140 minutos|8\/20)\b/i.test(
          [old.title, old.body, old.card, old.answer, old.explanation].join(" "),
        )
      )
        check(!!sourceLink(old.source), "Añade una fuente para los datos de la convocatoria.");
      if (old.kind === "social") await validateSocial(old);
      doc = { ...old, state: "approved" };
    } else if (action === "posted") {
      check(
        old.kind === "social" && old.state === "approved",
        "Aprueba el contenido primero.",
        409,
      );
      doc = { ...old, state: "posted" };
    } else if (action === "review") doc = { ...old, state: "draft" };
    else if (action === "test") return sendTest(old, actor, env);
    else if (action === "blog") {
      check(
        old.kind === "article" && old.state === "approved",
        "Aprueba el artículo primero.",
        409,
      );
      const post = await savePost(
        actor,
        {
          _id: slugify(old.title),
          action: "draft",
          version: 0,
          category: "gramatica",
          art: "notebook",
          exam: "guardia-civil",
          title: old.title,
          author: brand,
          body: old.body + "\n\n" + old.link,
          excerpt: old.body.slice(0, 240),
        },
        now,
      );
      doc = { ...old, state: "transferred", blogId: post._id };
    } else check(false);
  }
  const row = await store().save(
    collection("drafts", env),
    {
      ...doc,
      _id: id,
      created: old?.created || now,
      updated: now,
      history: [...history.slice(-49), { action, at: now, actor: actor._id }],
    },
    input.version,
  );
  return { id: row.id, v: row.v };
}

async function brief(kind, env, now) {
  check(kinds.includes(kind));
  const { day } = periods(now);
  const settings = await control(env);
  const topics = Object.values((await catalogue()).items)
    .map((i) => i.live)
    .filter((p) => p?.level === "Examen");
  const n = Math.floor(Date.parse(day) / 86400000);
  const topic = settings.focus || topics[n % topics.length]?.title?.es;
  check(topic, "Publica el temario de examen.", 409);
  return {
    topic,
    kind,
    design: formats[n % 3],
    level: ["básico", "intermedio", "avanzado"][Math.floor(n / 3) % 3],
  };
}

export async function command(user, input, env = process.env, now = Date.now()) {
  authorize(user, "settings");
  if (input.action === "lead") return saveLead(input, env, now);
  if (["preferences", "toggle", "pause"].includes(input.action)) {
    await configure(user, input, env, now);
    return { ok: true };
  }
  if (input.action === "suggest") {
    const spec = await brief(input.kind, env, now);
    return {
      draft: await suggest({ ...spec, topic: line(input.topic, 120) || spec.topic }, env, now),
    };
  }
  return save(user, input, env, now);
}

export async function daily(env = process.env, now = Date.now()) {
  const settings = await control(env);
  if (!active(settings, env)) return { skipped: true };
  const { day } = periods(now);
  const jobs = collection("jobs", env);
  const job = { _id: day, created: now, state: "working", v: 1 };
  if (!(await store().insertMissing(jobs, [job]))) return { skipped: true };
  try {
    const spec = await brief("social", env, now);
    const posts = (await documents(env)).filter((d) => d.kind === "social" && d.day);
    const target = posts.length
      ? posts[
          Math.floor((Date.parse(day) - Date.parse(periods(settings.started).day)) / 86400000) %
            posts.length
        ]
      : null;
    const mail = await sendReminders(env, now);
    const state = mail.failed ? "failed" : "ready";
    await store().save(jobs, { ...job, ...spec, mail, state, draftId: target?.id || null }, 1);
    return { state, mail };
  } catch {
    await store().save(jobs, { ...job, state: "failed" }, 1);
    return { state: "failed" };
  }
}
