import { store } from "../db.js";
import { siteOrigin } from "../site-origin.js";
import { deliver } from "../mail.js";
import { hasPaidPlus, fee, termForPrice } from "../billing/access.js";
import { collection, line, check, assertActive, control, text, periods } from "./control.js";
import { record, canContact, saveLead, leadKey } from "./records.js";
import { discover, suggest } from "./assistant.js";

export async function research(spec, env, now, send) {
  const leads = await discover(spec.city + " · " + spec.region, env, now, send);
  let found = 0;
  for (const item of leads) {
    if (await store().get(collection("leads", env), leadKey(item.url))) continue;
    try {
      await saveLead({ ...item, version: 0, stage: "research" }, env, now, "web");
      found++;
    } catch (e) {
      if (![409, 422].includes(e.status)) throw e;
    }
  }
  return found;
}

export async function revenue(env, now, stats) {
  const users = await store().list("users", { role: "student", active: true }, "created", 0, {
    billing: 1,
  });
  const subscribers = users.filter((u) => u.billing?.live && hasPaidPlus(u, now));
  const paid = subscribers.length;
  const gross = Math.round(
    subscribers.reduce((sum, u) => {
      const term = termForPrice(u.billing.price);
      return sum + term.amount / term.months;
    }, 0),
  );
  const partners = await store().list(collection("leads", env), {}, "updated", 0);
  const referrals = partners
    .filter((p) => p.code)
    .map((p) => {
      const row = stats.find((r) => r.source === "partner" && r.campaign === p._id);
      const buyers = row?.buyers || 0;
      return {
        name: p.name,
        code: p.code,
        visits: row?.visit || 0,
        buyers,
        estimate: Math.round((buyers * fee * p.commission) / 100),
      };
    });
  return { paid, gross, referrals, allowance: Math.floor(gross * 0.1) };
}

export async function compose(input, env, now, send) {
  const reply = input.action === "reply";
  const row = await record(reply ? "comments" : "leads", input.id, env, input.version);
  check(reply ? !row.closed : canContact(row), "Revisa el permiso de contacto.", 409);
  const day = periods(now).day;
  const id = (reply ? "reply-" : "lead-") + row._id + "-" + day;
  const name = collection("outbox", env);
  if (await store().get(name, id)) return { id };
  const draft = await suggest(
    {
      kind: reply ? "reply" : "collaboration",
      topic: reply
        ? row.question.slice(0, 120)
        : [row.name, row.city, row.stage].join(" · ").slice(0, 120),
    },
    env,
    now,
    send,
  );
  await store().insertMissing(name, [
    {
      _id: id,
      ref: row._id,
      version: row.v,
      reply,
      created: now,
      updated: now,
      state: "draft",
      v: 1,
      title: line(draft.title, 110, true),
      body: text(draft.body, 1950, true),
      summary: text(draft.summary, 700, true),
    },
  ]);
  return { id };
}

export async function outreach(input, env, now, send = deliver) {
  const name = collection("outbox", env);
  const doc = await record("outbox", input.id, env, input.version);
  check(doc.v === input.version);
  const current = async () => {
    const row = await record(doc.reply ? "comments" : "leads", doc.ref, env, doc.version);
    check(doc.reply ? !row.closed : canContact(row), "Revisa el permiso de contacto.", 409);
    return row;
  };
  if (input.step === "archive" && ["approved", "draft", "uncertain"].includes(doc.state)) {
    await store().save(name, { ...doc, state: "archived", updated: now }, doc.v);
    return { ok: true };
  }
  await current();
  if (input.step === "approve" && doc.state === "draft") {
    await store().save(
      name,
      {
        ...doc,
        state: "approved",
        updated: now,
        title: line(input.title, 110, true),
        body: text(input.body, 1950, true),
      },
      doc.v,
    );
    return { ok: true };
  }
  check(doc.state === "approved" && !doc.reply && ["send", "open"].includes(input.step));
  assertActive(await control(env), env);
  const lead = await current();
  const body =
    doc.body +
    "\n\n" +
    siteOrigin(env) +
    "/diagnostico?utm_source=partner&utm_campaign=" +
    lead._id;
  if (input.step === "open")
    return {
      href:
        "mailto:" +
        encodeURIComponent(lead.email) +
        "?subject=" +
        encodeURIComponent(doc.title) +
        "&body=" +
        encodeURIComponent(body),
    };
  const claim = await store().save(name, { ...doc, state: "sending", updated: now }, doc.v);
  let sent = false;
  try {
    await current();
    assertActive(await control(env), env);
    sent = await send({ to: lead.email, subject: doc.title, text: body }, env);
    check(sent, "Comprueba la entrega antes de volver a enviar.", 503);
    return { ok: true };
  } finally {
    await store().save(name, { ...doc, state: sent ? "sent" : "uncertain", updated: now }, claim.v);
  }
}
