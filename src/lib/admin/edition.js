// An explicit offline admin operation on a trusted export, never run by the app.
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { validateBackup } from "./backup.js";
import { conflict } from "../db.js";
import { ensure } from "./structure.js";
import { examRoute } from "../learning/exam.js";

export function editionDigest({ fields, diagnostic, items, posts }) {
  // Ignore reviewer IDs and account data. The hashes identify immutable revisions.
  const pointers = Object.keys(items)
    .sort()
    .map((k) => {
      const item = items[k];
      return [k, item.status, item.live?.hash, item.draft?.hash];
    });
  const versions = posts.map((p) => [p._id, p.v]).sort(([a], [b]) => a.localeCompare(b));
  return createHash("sha256")
    .update(JSON.stringify([fields, diagnostic, pointers, versions]))
    .digest("hex");
}

export function editionPlan(data, site, catalogue, posts) {
  ensure(site && catalogue && data.fields?.exam && data.replaces, "edition");
  // The earlier Guardia Civil publication retained superseded posts in the
  // database. Only ignore those archived rows for this additive release.
  const sourcePosts = data.fields.studio
    ? posts.filter((p) => p.state !== "archived" || data.posts.some((row) => row._id === p._id))
    : posts;
  const current = editionDigest({ ...site, items: catalogue.items, posts: sourcePosts });
  if (current !== data.replaces) conflict();
  const items = validateBackup(data);
  const live = Object.values(items).map((i) => i.live);
  ensure(
    live.every((p) => p && p.routes.includes(examRoute)) &&
      live.some((p) => p.kind === "route") &&
      live.some((p) => p.kind === "paper") &&
      live.some((p) => p.kind === "lesson" && p.level === "Examen"),
    "edition",
  );
  ensure(
    data.diagnostic.every((q) => items[q.topicId]?.live?.access === "free"),
    "diagnostic",
  );
  // The launch edition can append the two opt-in forms. Existing forms, recipients and account copy stay intact.
  const forms = site.fields.forms;
  if (data.fields.studio) {
    const next = data.fields.forms;
    ensure(
      next.contact === forms.contact &&
        isDeepStrictEqual(next.items.slice(0, forms.items.length), forms.items) &&
        next.items
          .slice(forms.items.length)
          .every((f) => ["plus", "privacidad"].includes(f.id) && !Object.hasOwn(f, "recipient")),
      "forms",
    );
  } else ensure(isDeepStrictEqual(data.fields.forms, forms), "forms");
  for (const field of ["account", "cookieBanner", "contact"])
    ensure(isDeepStrictEqual(data.fields[field], site.fields[field]), field);
  const byId = new Map(posts.map((p) => [p._id, p]));
  const added = [];
  for (const post of data.posts) {
    ensure(typeof post._id === "string" && /^[a-z0-9-]+$/.test(post._id), "posts");
    const prior = byId.get(post._id);
    if (prior) {
      ensure(post.v === prior.v, "posts");
      byId.delete(post._id);
    } else {
      ensure(
        post.v === 1 && post.state === "release" && post.exam === examRoute && !post.cover,
        "posts",
      );
      added.push(post);
    }
  }
  // Keep unpublished work and all previous immutable lesson and mock revisions.
  const archive = [...byId.values()].filter((p) => p.state === "release");
  if (data.fields.studio) ensure(!archive.length, "posts");
  return { items, added, archive };
}

export async function publishEdition(connection, data, apply) {
  const db = connection.db;
  return connection.transaction(async (session) => {
    const options = { session };
    const collection = (name) => db.collection(name);
    const site = await collection("site").findOne({ _id: "main" }, options);
    const catalogue = await collection("catalogues").findOne({ _id: "main" }, options);
    const posts = await collection("posts").find({}, options).toArray();
    const { items, added, archive } = editionPlan(data, site, catalogue, posts);
    const summary = {
      items: Object.keys(items).length,
      newPosts: added.length,
      archived: archive.length,
    };
    if (!apply) return summary;
    const id = randomUUID(),
      created = Date.now();
    await collection("revisions").bulkWrite(
      data.revisions.map(({ _id, key, pack }) => ({
        updateOne: {
          filter: { _id },
          update: { $setOnInsert: { key, pack, created, v: 1 } },
          upsert: true,
        },
      })),
      options,
    );
    await collection("audit").insertOne(
      {
        _id: id,
        action: "edition",
        actor: "admin-cli",
        created,
        previous: catalogue.audit,
        revision: catalogue.v + 1,
        before: {
          fields: site.fields,
          diagnostic: site.diagnostic,
          items: catalogue.items,
          posts: archive.map((p) => p._id),
          siteAudit: site.audit,
        },
        added: added.map((p) => p._id),
      },
      options,
    );
    for (const post of archive) {
      const res = await collection("posts").updateOne(
        { _id: post._id, v: post.v },
        { $set: { state: "archived", updated: created }, $inc: { v: 1 } },
        options,
      );
      if (res.matchedCount !== 1) conflict();
    }
    if (added.length) await collection("posts").insertMany(added, options);
    for (const [name, doc, patch] of [
      ["catalogues", catalogue, { items, lastImport: null }],
      ["site", site, { fields: data.fields, diagnostic: data.diagnostic, updated: created }],
    ]) {
      const res = await collection(name).updateOne(
        { _id: "main", v: doc.v },
        { $set: { ...patch, audit: id }, $inc: { v: 1 } },
        options,
      );
      if (res.matchedCount !== 1) conflict();
    }
    return { ...summary, audit: id };
  });
}
