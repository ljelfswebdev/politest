import { RequestError } from "../request-error.js";
import { cents, periodFields } from "../billing/periods.js";
import { validateExamQuestion } from "./validation.js";
import { coachingLabels, studioLabels } from "./studio-labels.js";

export function fingerprint(value) {
  return String(value)
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("/", " slash ")
    .replace(/[’‘']/gu, "")
    .replace(/_+/gu, " gap ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const clean = (value, max = 650) =>
  typeof value === "string" && value.trim() && value.length <= max && !/[<>\u0000]/.test(value);
function requireValid(ok, where) {
  if (!ok) throw new RequestError("Revisa el contenido · " + where, 422);
}
export function validateDraft(d) {
  requireValid(
    typeof d?.id === "string" &&
      /^[a-z0-9-]{1,80}$/.test(d.id) &&
      ["email", "social", "article"].includes(d.kind) &&
      clean(d.title, 110) &&
      !/[\r\n]/.test(d.title) &&
      clean(d.body, d.kind === "article" ? 6000 : 2100) &&
      typeof d.link === "string" &&
      /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(d.link),
    "campaign",
  );
  if (d.kind !== "social") return;
  requireValid(
    ["quiz", "post", "reel"].includes(d.design) &&
      clean(d.card, 155) &&
      clean(d.answer, 115) &&
      clean(d.explanation, 180) &&
      clean(d.altText, 650) &&
      Array.isArray(d.options),
    d.id,
  );
  requireValid(
    d.design === "post"
      ? d.options.length === 0
      : d.options.length === 4 &&
          d.options.every((o) => clean(o, 54)) &&
          new Set(d.options.map(fingerprint)).size === 4 &&
          d.options.includes(d.answer),
    d.id,
  );
}
function validatePeriods(pricing) {
  const keys = Object.keys(periodFields);
  if (!pricing || !keys.some((key) => Object.hasOwn(pricing, key))) return;
  for (const key of keys) {
    requireValid(clean(pricing[key], 100), "pricing." + key);
  }
  const month = cents(pricing.monthlyPrice);
  const quarter = cents(pricing.quarterlyPrice);
  const year = cents(pricing.annualPrice);
  requireValid(month > 0, "pricing.monthlyPrice");
  requireValid(quarter > month && quarter < 3 * month, "pricing.quarterlyPrice");
  requireValid(year > quarter && year < 4 * quarter, "pricing.annualPrice");
  for (const [key, tokens] of [
    ["savingsLabel", ["{amount}", "{percent}"]],
    ["monthlyEquivalent", ["{price}"]],
  ]) {
    let template = pricing[key];
    for (const token of tokens) {
      requireValid(template.includes(token), "pricing." + key);
      template = template.replace(token, "");
    }
    requireValid(!/[{}]/.test(template), "pricing." + key);
  }
}

export function validateStudio({ fields }) {
  validatePeriods(fields.pricing);
  if (!fields.studio) return;
  const { studio, vocabulary, diagnostics, pricing, exam, answerKeys, campaign, reinforcement } =
    fields;
  requireValid(
    Array.isArray(reinforcement) &&
      reinforcement.length > 0 &&
      new Set(reinforcement.map((r) => r.id)).size === reinforcement.length &&
      reinforcement.every((r) => clean(r.title) && /^\/gramatica\/[a-z0-9-]+$/.test(r.link)),
    "reinforcement",
  );
  requireValid(
    Array.isArray(answerKeys) &&
      new Set(answerKeys.map((k) => k.keyPdf)).size === answerKeys.length &&
      answerKeys.every(
        (k) =>
          k.keyPdf &&
          exam?.sessions.some(
            (s) =>
              s.year === k.year &&
              s.keyPdf === k.keyPdf &&
              s.paperA === k.paperA &&
              s.paperB === k.paperB,
          ) &&
          [k.modelA, k.modelB].every((a) => typeof a === "string" && /^[ABCD]{21}$/.test(a)),
      ),
    "answerKeys",
  );
  requireValid(Array.isArray(campaign) && campaign.length <= 366, "campaign");
  const days = new Set(),
    cards = new Set(),
    drafts = new Set();
  for (const d of campaign) {
    validateDraft(d);
    requireValid(!drafts.has(d.id), d.id);
    drafts.add(d.id);
    if (d.kind === "social") {
      requireValid(
        Number.isInteger(d.day) &&
          d.day >= 1 &&
          d.day <= 366 &&
          !days.has(d.day) &&
          !cards.has(fingerprint(d.card)),
        d.id,
      );
      days.add(d.day);
      cards.add(fingerprint(d.card));
    }
  }
  for (const key of Object.keys(studioLabels)) requireValid(clean(studio[key]), "studio." + key);
  const coachingKeys = Object.keys(coachingLabels);
  if (coachingKeys.some((key) => Object.hasOwn(studio, key))) {
    for (const key of coachingKeys) requireValid(clean(studio[key], 200), "studio." + key);
  }
  requireValid(studio.archiveTitle.includes("{year}"), "archiveTitle");
  requireValid(
    /^[1-9]\d{0,2},\d{2} €$/.test(pricing.monthlyPrice) &&
      clean(pricing.interestButton) &&
      /^\/formularios\/[a-z0-9-]+$/.test(pricing.interestLink),
    "pricing",
  );
  requireValid(
    Array.isArray(vocabulary) && vocabulary.length > 0 && vocabulary.length <= 60,
    "vocabulary",
  );
  const ids = new Set(),
    words = new Set();
  for (const deck of vocabulary) {
    requireValid(
      /^[a-z][a-z0-9-]{1,30}$/.test(deck.id) &&
        !ids.has(deck.id) &&
        clean(deck.name, 100) &&
        ["free", "plus"].includes(deck.access) &&
        Array.isArray(deck.cards) &&
        deck.cards.length > 1 &&
        deck.cards.length <= 120,
      "vocabulary",
    );
    ids.add(deck.id);
    for (const card of deck.cards) {
      const key = fingerprint(card.en);
      requireValid(
        typeof card.id === "string" &&
          card.id.startsWith(deck.id + "-") &&
          /^[a-z0-9-]+$/.test(card.id) &&
          !ids.has(card.id) &&
          !words.has(key) &&
          key &&
          ["en", "es", "example", "tip"].every((k) => clean(card[k])),
        card.id,
      );
      ids.add(card.id);
      words.add(key);
    }
  }
  requireValid(
    Array.isArray(diagnostics) &&
      diagnostics.length > 0 &&
      diagnostics.every((set) => Array.isArray(set) && set.length === 10),
    "diagnostics",
  );
}
export function auditQuestions(packs, site) {
  const rows = packs.filter((p) => p.kind === "lesson" || p.kind === "paper");
  const topics = new Map(rows.filter((p) => p.topic).map((p) => [p.topic.slug, p.topic]));
  const units = new Map([...topics.values()].map((t) => [t.id, t]));
  const ids = new Set(),
    prompts = new Map(),
    sets = new Map(),
    frames = new Map();
  const similar = [];
  let exam = 0;
  function register(q, isExam) {
    requireValid(clean(q.id, 100) && !ids.has(q.id) && clean(q.prompt, 1500), q.id);
    ids.add(q.id);
    const key = fingerprint(q.prompt);
    requireValid(key && !prompts.has(key), q.id + " · enunciado duplicado · " + prompts.get(key));
    prompts.set(key, q.id);
    if (!isExam) return;
    validateExamQuestion(q, q.id);
    requireValid(
      clean(q.feedback?.es, 1500) &&
        clean(q.feedback?.en, 1500) &&
        q.options.every((o) => clean(o.text) && clean(o.reason)) &&
        new Set(q.options.map((o) => o.id)).size === 4 &&
        new Set(q.options.map((o) => fingerprint(o.text))).size === 4,
      q.id,
    );
    const set = JSON.stringify(
      q.options.map((o) => [fingerprint(o.text), fingerprint(o.reason)]).sort(),
    );
    requireValid(
      !sets.has(set),
      q.id + " · opciones y explicaciones duplicadas · " + sets.get(set),
    );
    sets.set(set, q.id);
    exam++;
    // A fresh person, year or city is not sufficient to make a second question.
    const frame = key
      .replace(
        /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|midnight|noon|half past two|a quarter to ten|ten past seven|dawn|sunset|lunchtime|four thirty|six|eight|nine)\b/gu,
        "*",
      )
      .replace(
        /\b(?:madrid|malaga|málaga|london|paris|lisbon|leeds|toledo|york|berlin|inés|tomás|bilbao|valencia|murcia|seville|dublin|lucas|marta|ana|elena|max|lola|alicia|teresa|james|tom|emma|mario|ruth|nora|alba|irene|diego|clara|pablo|leo|sam|luis|miguel|mark|[0-9]+)\b/gu,
        "*",
      );
    if (frames.has(frame)) similar.push([frames.get(frame), q.id]);
    frames.set(frame, q.id);
  }
  for (const p of rows) {
    const isExam = p.kind === "paper" || p.topic?.level === "Examen";
    const within = new Set();
    for (const q of p.questions) {
      if (p.kind === "paper") {
        const choices = JSON.stringify(q.options.map((o) => fingerprint(o.text)).sort());
        requireValid(!within.has(choices), q.id + " · opciones repetidas en el mismo simulacro");
        within.add(choices);
        const [slug, block] = String(q.anchor || "").split("#");
        const topic = topics.get(slug);
        requireValid(
          topic?.blocks.some((b) => b.kind === block) &&
            Object.hasOwn(topic.objectives, q.objective),
          q.id + " · enlace",
        );
      }
      register(q, isExam);
    }
  }
  for (const r of site.fields.reinforcement || []) {
    requireValid(
      units.has(r.id) && topics.get(r.link.slice("/gramatica/".length))?.access === "free",
      r.id + " · refuerzo",
    );
  }
  for (const q of [...site.diagnostic, ...site.fields.diagnostics.flat()]) {
    requireValid(
      units.has(q.topicId) && Object.hasOwn(units.get(q.topicId).objectives, q.objective),
      q.id,
    );
    register(q, true);
  }
  for (const q of site.fields.demos.slice(0, 3)) register(q, true);
  for (const d of site.fields.campaign || [])
    if (d.kind === "social")
      requireValid(!prompts.has(fingerprint(d.card)), d.id + " · enunciado de curso");
  requireValid(
    !similar.length,
    "variaciones de nombre o fecha · " + similar.slice(0, 3).flat().join(" / "),
  );
  return { total: ids.size, exam, unique: prompts.size, options: sets.size };
}
