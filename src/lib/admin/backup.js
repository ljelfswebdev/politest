import { collection } from "../marketing/control.js";
import { validateStudio, validateDraft, auditQuestions } from "./quality.js";
import { validateSiteExam } from "./exam.js";
import { structure } from "./structure.js";
import { createHash } from "node:crypto";
import { store } from "../db.js";
import { RequestError } from "../request-error.js";
import { validateBatch } from "./validation.js";
import { describe } from "./catalogue.js";
import { can } from "./definitions.js";

export async function exportContent(user) {
  if (!can(user, "settings")) throw new RequestError("Acceso restringido.", 403);
  const db = store();
  const [doc, site, posts, media] = await Promise.all([
    db.get("catalogues", "main"),
    db.get("site", "main"),
    db.list("posts", {}, "updated", 0, { updatedBy: 0 }),
    db.list("media", {}, "created", 0),
  ]);
  const items = Object.fromEntries(
    Object.entries(doc.items).map(([k, { live, draft, status }]) => [k, { live, draft, status }]),
  );
  const ids = [
    ...new Set(
      Object.values(items)
        .flatMap((i) => [i.live?.hash, i.draft?.hash])
        .filter(Boolean),
    ),
  ];
  const revisions = await Promise.all(
    ids.map(async (id) => {
      const row = await db.get("revisions", id);
      if (!row) throw new RequestError("Revisión no disponible.", 409);
      const { _id, key, pack } = row;
      return { _id, key, pack };
    }),
  );
  const campaigns = site.fields.studio
    ? await db.list(collection("drafts"), {}, "updated", 0, {
        history: 0,
        ticket: 0,
        expires: 0,
        publishedId: 0,
      })
    : [];
  return {
    format: "politest-1",
    ...(campaigns.length
      ? {
          campaigns: campaigns.map((d) =>
            ["posting", "uncertain"].includes(d.state) ? { ...d, state: "draft" } : d,
          ),
        }
      : {}),
    fields: site.fields,
    diagnostic: site.diagnostic,
    items,
    revisions,
    posts,
    media: media.map(({ _id, kind, url, publicId }) => ({ _id, kind, url, publicId })),
  };
}
export function validateBackup(data) {
  const fail = () => {
    throw Error("Copia de contenido no válida.");
  };
  if (
    data.format !== "politest-1" ||
    !data.fields?.guest ||
    !data.fields?.member ||
    !data.diagnostic?.length ||
    !Array.isArray(data.posts) ||
    !Array.isArray(data.media)
  )
    fail();
  for (const [name, validate] of Object.entries(structure)) {
    if (!Object.hasOwn(data.fields, name)) fail();
    validate(data.fields[name]);
  }
  if (data.fields.forms?.items.some((f) => Object.hasOwn(f, "recipient"))) fail();
  validateSiteExam(data);
  const profiles = data.revisions.map((r) => r.pack).filter((p) => p.kind === "route");
  const media = new Map(data.media.map((image) => [image._id, image.url]));
  const hashes = new Map();
  for (const { _id, key, pack } of data.revisions) {
    if (
      createHash("sha256").update(JSON.stringify(pack)).digest("hex") !== _id ||
      key !== (pack.topic || pack).id
    )
      fail();
    validateBatch(pack, profiles);
    if (pack.kind === "paper") {
      for (const q of pack.questions) if (q.imageId && media.get(q.imageId) !== q.image) fail();
    }
    hashes.set(_id, pack);
  }
  const items = {};
  for (const [id, item] of Object.entries(data.items)) {
    if (!/^[a-z][a-z0-9-]+$/.test(id) || !["draft", "review", "published"].includes(item.status))
      fail();
    const resolve = (info) => {
      const pack = hashes.get(info.hash);
      if (!pack || (pack.topic || pack).id !== id) fail();
      return describe(pack);
    };
    items[id] = {
      draft: resolve(item.draft),
      live: item.live ? resolve(item.live) : null,
      status: item.status,
    };
  }
  validateStudio(data);
  if (data.campaigns !== undefined) {
    if (
      !Array.isArray(data.campaigns) ||
      !data.fields.studio ||
      new Set(data.campaigns.map((d) => d.id)).size !== data.campaigns.length
    )
      fail();
    for (const d of data.campaigns) {
      validateDraft(d);
      if (
        d.id !== d._id ||
        !["draft", "approved", "posted", "transferred"].includes(d.state) ||
        ["history", "ticket", "expires", "publishedId"].some((k) => Object.hasOwn(d, k))
      )
        fail();
      if (d.source && (!URL.canParse(d.source) || !d.source.startsWith("https://"))) fail();
    }
  }
  if (data.fields.studio)
    auditQuestions(
      Object.values(items)
        .filter((i) => i.live)
        .map((i) => hashes.get(i.live.hash)),
      data,
    );
  return items;
}
// Only for an explicit, trusted export on a new database. Never overwrite an
// existing installation or populate content as a side effect of a page view.
export async function restoreContent(data) {
  const db = store();
  for (const c of ["catalogues", "site", "revisions", "posts", "media", collection("drafts")])
    if ((await db.list(c, {}, "_id", 1)).length)
      throw new RequestError("La base de destino ya contiene datos.", 409);
  const items = validateBackup(data);
  const created = Date.now();
  for (const c of ["media", "posts", "revisions"]) {
    if (data[c].length)
      await db.insertMissing(
        c,
        data[c].map((r) => ({ created, ...r, v: 1 })),
      );
  }
  if (data.campaigns?.length) {
    // Re-review every draft on a new installation before it can trigger a message.
    await db.insertMissing(
      collection("drafts"),
      data.campaigns.map((d) => ({ ...d, state: "draft", v: 1 })),
    );
  }
  await db.save("site", {
    _id: "main",
    fields: data.fields,
    diagnostic: data.diagnostic,
    updated: created,
  });
  await db.save("catalogues", { _id: "main", items });
  return Object.keys(items).length;
}
