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
import { calendar, slot } from "./calendar.js";
import { compose, outreach, research, revenue } from "./growth.js";
import { performance, syncInstagram } from "./insights.js";
import { instagram } from "./instagram.js";
import { saveLead, canContact } from "./records.js";
import { suggest } from "./assistant.js";
import { sendTest, sendReminders } from "./reminders.js";
import { totals } from "./events.js";

const kinds = ["social", "article", "email"];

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
  return [...rows.values()].sort((a, b) => (a.scheduled || "z").localeCompare(b.scheduled || "z"));
}

export async function asset(user, id, env = process.env) {
  authorize(user, "settings");
  const doc = (await documents(env)).find((x) => x.id === id);
  check(doc?.kind === "social", "Recurso no disponible.", 404);
  return doc;
}

export async function dashboard(user, env = process.env, now = Date.now()) {
  authorize(user, "settings");
  const [docs, settings, leads, runs, signals, comments, outbox] = await Promise.all([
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
    store().list(collection("comments", env), { closed: false }, "created", 40),
    store().list(collection("outbox", env), {}, "updated", 80),
  ]);
  const stats = totals(signals.filter((x) => x.created >= now - 30 * 86400000));
  const [growth, sales] = await Promise.all([performance(env, stats), revenue(env, now, stats)]);
  const { revision, focus, daily, monthly, paused, enabled, articles } = settings;
  return {
    docs: docs.map((d) => {
      const safe = { ...d };
      delete safe.ticket;
      return safe;
    }),
    leads,
    growth,
    sales,
    comments,
    outbox,
    calendar: calendar(settings, now),
    runs,
    stats,
    settings: { revision, focus, daily, monthly, paused, enabled, articles },
    usage: counters(settings, now),
    ready: {
      ...connections(env),
      running: active(settings, env),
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
  if (old?.state === "posting" || old?.state === "uncertain") {
    check(action === "posted" || action === "review", "Confirma el estado en Instagram.", 409);
    check(!old.expires || old.expires < now, "Publicación en curso.", 409);
  }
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
    if (kind === "social") {
      if (doc.scheduled)
        check(
          !docs.some((d) => d.id !== id && d.kind === "social" && d.scheduled === doc.scheduled),
          "Ya hay una publicación para este día.",
          409,
        );
      await validateSocial(doc);
    }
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
        old.kind === "social" && ["approved", "posting", "uncertain"].includes(old.state),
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
          _id: slugify(old.title).slice(0, 90).replace(/-+$/, ""),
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
  delete doc.ticket;
  delete doc.expires;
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
  const spec = slot(await control(env), now);
  const docs = await documents(env);
  const avoid = docs
    .filter((d) => d.kind === kind)
    .sort((a, b) => (b.updated || 0) - (a.updated || 0))
    .slice(0, 6)
    .map((d) => d.title);
  const signals = await store().list(collection("signals", env), {}, "created", 1000);
  const { best } = await performance(env, totals(signals));
  return { ...spec, kind, avoid, best };
}

export async function command(user, input, env = process.env, now = Date.now()) {
  authorize(user, "settings");
  if (input.action === "lead") return saveLead(input, env, now);
  if (input.action === "research")
    return { found: await research(slot(await control(env), now), env, now) };
  if (input.action === "instagram") return instagram(user, input, env, now);
  if (input.action === "sync") return syncInstagram(env, now);
  if (["compose", "reply"].includes(input.action)) return compose(input, env, now);
  if (input.action === "outreach") return outreach(input, env, now);
  if (["preferences", "toggle", "pause"].includes(input.action)) {
    const settings = await configure(user, input, env, now);
    if (input.action === "toggle" && active(settings, env)) return daily(env, now, fetch, true);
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

async function prepare(kind, env, now, send) {
  const { day } = periods(now);
  const existing = (await documents(env)).find((d) => d.kind === kind && d.scheduled === day);
  if (existing) return existing.id;
  const spec = await brief(kind, env, now);
  const draft = await suggest(spec, env, now, send);
  const row = await save(
    { _id: "scheduler" },
    { ...draft, action: "save", version: 0, scheduled: day },
    env,
    now,
  );
  return row.id;
}

async function followups(env, now, send) {
  const leads = await store().list(collection("leads", env), {}, "updated", 0);
  const due = leads.filter((l) => canContact(l) && l.next && l.next <= periods(now).day);
  const queue = await store().list(collection("outbox", env), {}, "created", 0);
  const pending = due.filter(
    (l) => !queue.some((d) => d.ref === l._id && d.version === l.v && d.state !== "archived"),
  );
  return Promise.all(
    pending.slice(0, 3).map((l) => compose({ id: l._id, version: l.v }, env, now, send)),
  );
}

async function report(env, now) {
  const signals = await store().list(collection("signals", env), {}, "created", 0);
  const recent = signals.filter((s) => s.created >= now - 7 * 86400000);
  const { gross, paid, allowance } = await revenue(env, now, totals(recent));
  const count = (event) => recent.filter((s) => s.event === event).length;
  return {
    gross,
    paid,
    allowance,
    visits: count("visit"),
    registrations: count("register"),
    buyers: count("buyers"),
  };
}

export async function daily(env = process.env, now = Date.now(), send = fetch, launch = false) {
  const settings = await control(env);
  if (!active(settings, env)) return { skipped: true };
  const spec = slot(settings, now);
  const { day, weekday } = spec;
  const jobs = collection("jobs", env);
  const job = { ...spec, _id: day, created: now, state: "working", v: 1 };
  if (!(await store().insertMissing(jobs, [job]))) return { skipped: true };
  const tasks = {};
  const ready = connections(env);
  if (ready.ai) {
    tasks.draftId = () => prepare("social", env, now, send);
    if (launch || weekday === 1) tasks.found = () => research(spec, env, now, send);
    if ([3, 5].includes(weekday) && counters(settings, now).articles < settings.articles)
      tasks.article = () => prepare("article", env, now, send);
    if ([1, 4].includes(weekday)) tasks.followups = () => followups(env, now, send);
  }
  if (ready.instagram) tasks.insights = () => syncInstagram(env, now, send);
  if (weekday === 5) tasks.report = () => report(env, now);
  if (!launch) tasks.mail = () => sendReminders(env, now);
  const errors = [];
  await Promise.all(
    Object.entries(tasks).map(async ([name, run]) => {
      try {
        const value = await run();
        job[name] = value;
        if (value?.failed || value?.failures) errors.push(name);
      } catch (e) {
        errors.push(name + " (" + (e.status || 503) + ")");
      }
    }),
  );
  const state = errors.length ? "failed" : "ready";
  await store().save(jobs, { ...job, state, errors }, 1);
  return { state, errors };
}
