import { createHash } from "node:crypto";
import { conflict, store } from "../db.js";
import { check, collection, line, number, text } from "./control.js";
export const stages = ["research", "interested", "demo", "pilot", "won", "closed", "blocked"];

export function website(value) {
  const raw = line(value, 500, true);
  check(URL.canParse(raw));
  const url = new URL(raw);
  check(
    url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      /^(?:[a-z0-9-]+\.)+[a-z]{2,30}$/.test(url.hostname),
  );
  url.search = "";
  url.hash = "";
  return url.href;
}

export function leadKey(url) {
  const domain = new URL(url).hostname.replace(/^www\./, "");
  return createHash("sha256").update(domain).digest("hex");
}

export async function record(kind, id, env, version = undefined) {
  check(typeof id === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(id));
  const doc = await store().get(collection(kind, env), id);
  check(doc, "Registro desconocido.", 404);
  if (version !== undefined && doc.v !== version) conflict();
  return doc;
}

export async function saveLead(input, env, now, source = "manual") {
  const url = website(input.url);
  const id = leadKey(url);
  const version = number(input.version, Number.MAX_SAFE_INTEGER);
  const old = version ? await record("leads", input.id, env, version) : null;
  check(!old || old._id === id, "El dominio del centro no puede cambiar.");
  const email = line(input.email, 200).toLowerCase();
  check(!email || /^[a-z0-9.+_'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email));
  const next = line(input.next, 10);
  check(
    !next ||
      (/^20\d\d-\d\d-\d\d$/.test(next) &&
        Number.isFinite(Date.parse(next)) &&
        new Date(next).toISOString().startsWith(next)),
  );
  const stage = input.stage;
  check(stages.includes(stage));
  const permission = stage === "blocked" ? "" : line(input.permission, 300);
  check(
    !old?.permission || old.email === email || permission !== old.permission,
    "Actualiza el permiso al cambiar de dirección.",
  );
  const instagram = line(input.instagram, 150);
  check(!instagram || /^https:\/\/(?:www\.)?instagram\.com\/[a-z0-9._]{1,30}\/?$/i.test(instagram));
  const lead = {
    instagram,
    code: "gc-" + id.slice(0, 16),
    commission: number(input.commission ?? 0, 100),
    _id: id,
    url,
    name: line(input.name, 110, true),
    city: line(input.city, 70, true),
    email,
    stage,
    next,
    permission,
    notes: text(input.notes, 1200),
    created: old?.created ?? now,
    updated: now,
    permittedAt:
      permission && email
        ? old?.email === email && old?.permission === permission
          ? old.permittedAt
          : now
        : null,
    source: old?.source || source,
  };
  check(
    stage === "research" || stage === "closed" || stage === "blocked" || canContact(lead),
    "Registra el consentimiento antes de contactar.",
  );
  check(!permission || email, "Añade el correo autorizado.");
  if (!old && (await store().get(collection("leads", env), id))) conflict();
  await store().save(collection("leads", env), lead, version);
  return { id };
}

export function canContact(lead) {
  return Boolean(
    lead?.email &&
    lead.permission &&
    lead.permittedAt &&
    !["closed", "blocked"].includes(lead.stage),
  );
}
