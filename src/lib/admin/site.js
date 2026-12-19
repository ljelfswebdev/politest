import { coachingLabels } from "./studio-labels.js";
import { validateStudio } from "./quality.js";
import { addPeriodFields } from "../billing/periods.js";
import { validateExam, validateSiteExam } from "./exam.js";
import { structure, validateRecipients, ensure } from "./structure.js";
import { cache } from "react";
import { conflict, store } from "../db.js";
import { RequestError } from "../request-error.js";
import { getCover } from "./media.js";
import { can } from "./definitions.js";
import { safeNext } from "../learning/constants.js";
import { tilesFor } from "../learning/exercises.js";
import { randomUUID } from "node:crypto";

export const siteDocument = cache(async () => {
  const site = await store().get("site", "main");
  if (!site?.fields || !site.diagnostic)
    throw new RequestError("Contenido del sitio no disponible.", 503);
  return site;
});
export const siteFields = async () => (await siteDocument()).fields;

export function formEditorData(site) {
  const forms = site.fields.forms;
  return {
    ...forms,
    items: forms.items.map((f) => ({
      ...f,
      recipient:
        site.formRecipients?.[f.id] ||
        process.env.FORM_NOTIFICATION_EMAIL ||
        process.env.CONTACT_RECIPIENT_EMAIL ||
        "",
    })),
  };
}
const optional = new Set(["eyebrow", "highlight", "ending", "benefits", "secondary", "resume"]);
const protectedKeys = new Set(["type", "id", "topicId", "objective", "icon", "slots"]);
// The stored structure fixes the fields an editor can update. Never accept
// arbitrary keys, executable markup or a remote image URL from a form.
function checked(original, input, path, key, allowObjective = false) {
  if (key === "cover") return original;
  const diagnosticRule = key === "objective" && allowObjective;
  if (protectedKeys.has(key) && !diagnosticRule) {
    ensure(input === original, path);
    return original;
  }
  if (typeof original === "boolean") {
    ensure(typeof input === "boolean", path);
    return input;
  }
  if (typeof original === "string") {
    ensure(typeof input === "string" && input.length <= 3000 && !/[<>]/.test(input), path);
    const value = input.trim();
    ensure(value || optional.has(key), path);
    if (key === "monthlyPrice") ensure(/^[1-9]\d{0,2},\d{2} €$/.test(value), path);
    if (key === "source") ensure(/^https:\/\/[a-z0-9.-]+\//i.test(value), path);
    if (key === "link" || key.endsWith("Link")) {
      const next = (key === "primaryLink" || key === "secondaryLink") && value === "{siguiente}";
      ensure(next || !!safeNext(value, ""), path);
    }
    if (key === "position" || key === "mobilePosition")
      ensure(["auto", "left", "center", "right", "top", "bottom"].includes(value), path);
    return value;
  }
  if (Array.isArray(original)) {
    const flexible = key === "faq" || key === "sections";
    ensure(
      Array.isArray(input) &&
        (flexible ? input.length >= 1 && input.length <= 20 : original.length === input.length),
      path,
    );
    return input.map((value, i) =>
      checked(original[i] ?? original[0], value, path + "." + (i + 1), String(i), allowObjective),
    );
  }
  ensure(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).length === Object.keys(original).length,
    path,
  );
  return Object.fromEntries(
    Object.entries(original).map(([k, v]) => {
      ensure(Object.hasOwn(input, k), path + "." + k);
      return [k, checked(v, input[k], path + "." + k, k, allowObjective)];
    }),
  );
}
const unique = (xs) => new Set(xs.map((x) => x.trim().toLowerCase())).size === xs.length;
function checkExercises(qs) {
  for (const q of qs) {
    if (q.options)
      ensure(
        q.options.some((o) => o.id === q.answer) && unique(q.options.map((o) => o.text)),
        q.id,
      );
    if (q.pairs) {
      ensure(unique(q.pairs.map((p) => p.es)) && unique(q.pairs.map((p) => p.en)), q.id);
      q.left = q.pairs.map((p) => p.es);
      q.right = q.pairs.map((p) => p.en).reverse();
    }
    if (q.groups) {
      q.labels = q.groups.map((g) => g.label);
      const all = q.groups.flatMap((g) => g.items);
      ensure(unique(all) && unique(q.labels), q.id);
      q.cards = q.groups[0].items
        .flatMap((item, i) => [q.groups[1].items[i], item])
        .filter(Boolean);
      ensure(all.length === q.cards.length, q.id);
    }
    if (q.tiles) {
      const sequences = q.turns ? [q.turns] : q.accepted.map(tilesFor);
      for (const parts of sequences) {
        const remaining = q.tiles.map((t) => t.toLowerCase());
        ensure(parts.length === q.slots, q.id);
        for (const word of parts) {
          const i = remaining.indexOf(word.toLowerCase());
          ensure(i !== -1, q.id + " · Fichas");
          remaining.splice(i, 1);
        }
      }
    }
  }
}
export async function saveSite(user, { version, changes }) {
  if (!can(user, "settings")) throw new RequestError("Acceso restringido.", 403);
  const site = await store().get("site", "main");
  if (!site || site.v !== version) conflict();
  ensure(changes && typeof changes === "object" && Object.keys(changes).length > 0, "changes");
  for (const [section, input] of Object.entries(changes)) {
    if (section === "campaign") throw new RequestError("Usa el panel de marketing.", 422);
    if (section === "exam") {
      site.fields.exam = validateExam(input);
      continue;
    }
    if (Object.hasOwn(structure, section)) {
      const value = structure[section](input);
      if (section === "forms" && input.items.some((f) => Object.hasOwn(f, "recipient"))) {
        site.formRecipients = validateRecipients(input.items);
      }
      site.fields[section] = value;
      continue;
    }
    const diagnostic = section === "diagnostic";
    ensure(diagnostic || Object.hasOwn(site.fields, section), section);
    let original = diagnostic ? site.diagnostic : site.fields[section];
    if (section === "pricing" && input?.annualPrice && !original.annualPrice) {
      original = addPeriodFields(original);
    }
    // An older edition can opt into the complete set of editor-defined controls.
    if (section === "studio" && input?.retryFive && !original.retryFive) {
      original = {
        ...original,
        ...Object.fromEntries(Object.keys(coachingLabels).map((k) => [k, ""])),
      };
    }
    const value = checked(
      original,
      input,
      section,
      section,
      !!site.fields.studio && (diagnostic || section === "diagnostics"),
    );
    if (section === "guest" || section === "member") {
      value.cover = await getCover(input.cover?.id ?? null);
      if (section === "guest") ensure(!JSON.stringify(value).includes("{nombre}"), section);
    }
    if (section === "demos" || diagnostic) checkExercises(value);
    if (diagnostic) site.diagnostic = value;
    else site.fields[section] = value;
  }
  validateSiteExam(site);
  validateStudio(site);
  if (
    site.fields.studio &&
    Object.keys(changes).some((key) =>
      ["diagnostic", "diagnostics", "demos", "reinforcement"].includes(key),
    )
  ) {
    const { checkLiveQuestions, catalogue } = await import("./catalogue.js");
    await checkLiveQuestions(await catalogue(), site);
  }
  if (site.fields.menus) {
    delete site.fields.general.nav;
    delete site.fields.general.footerLinks;
  }
  const event = {
    _id: randomUUID(),
    actor: user._id,
    created: Date.now(),
    action: "site",
    ref: Object.keys(changes).join(","),
    previous: site.audit || null,
    revision: version + 1,
  };
  await store().save("audit", event);
  const saved = await store().save(
    "site",
    { ...site, audit: event._id, updated: event.created },
    version,
  );
  return { version: saved.v };
}
