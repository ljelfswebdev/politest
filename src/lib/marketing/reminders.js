import { brand } from "../brand.js";
import { siteOrigin } from "../site-origin.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { store, update } from "../db.js";
import { deliver, mailProvider } from "../mail.js";
import { check, marketingActive, collection, periods } from "./control.js";

export function optedIn(user) {
  return !!(
    user?.role === "student" &&
    user.active &&
    user.verifiedAt &&
    user.remindersAt &&
    user.email
  );
}

function tokenFor(user, env) {
  check(env.AUTH_SECRET?.length >= 32, "Falta la configuración de correo.", 503);
  const signature = createHmac("sha256", env.AUTH_SECRET)
    .update("reminders/" + user._id + "/" + user.remindersAt)
    .digest("hex");
  return user._id + "." + signature;
}
export async function unsubscribe(token, env = process.env, now = Date.now()) {
  if (typeof token !== "string" || !/^[a-zA-Z0-9-]{1,80}\.[0-9a-f]{64}$/.test(token)) return false;
  const id = token.split(".")[0];
  const user = await store().get("users", id);
  if (!optedIn(user) || !timingSafeEqual(Buffer.from(tokenFor(user, env)), Buffer.from(token)))
    return false;
  await update("users", id, (u) =>
    u.remindersAt === user.remindersAt ? { ...u, remindersAt: null, remindersChanged: now } : null,
  );
  return true;
}
export function message(doc, user, env, test = false) {
  const url = new URL(siteOrigin(env));
  check(url.protocol === "https:" && !url.username && !url.password);
  const origin = url.origin;
  const action = origin + doc.link + "?utm_source=email&utm_campaign=" + doc.id;
  const stop = test ? origin + "/mi-cuenta/perfil" : origin + "/baja#" + tokenFor(user, env);
  return {
    to: user.email,
    subject: (test ? "[Prueba] " : "") + doc.title,
    text: doc.body + "\n\n" + action + "\n\n" + brand + " · Cancelar recordatorios\n" + stop,
  };
}

// Only the admin's own test inbox can receive a message through this request.
export async function sendTest(doc, user, env) {
  check(
    (await marketingActive(env)) &&
      doc.kind === "email" &&
      user.role === "admin" &&
      user.active &&
      mailProvider(env) &&
      user.email,
    "Revisa el correo de prueba.",
    409,
  );
  check(await deliver(message(doc, user, env, true), env), "No se ha entregado la prueba.", 503);
  return { ok: true };
}
export function reminderFor(user, history, now) {
  if (!optedIn(user)) return null;
  const completed = history.filter((a) => a.submitted).sort((a, b) => b.submitted - a.submitted);
  const latest = completed[0]?.submitted || user.remindersAt;
  if (now - Math.max(latest, user.remindersAt) >= 7 * 86400000) return "correo-5";
  if (!completed.length) return "correo-1";
  if (!completed.some((a) => a.mode === "paper"))
    return completed[0].mode === "diagnostic" ? "correo-2" : "correo-3";
  return periods(now).weekday === 1 ? "correo-4" : null;
}
export async function sendReminders(env, now, send = deliver) {
  const result = { sent: 0, failed: 0 };
  if (!(await marketingActive(env)) || env.POLITEST_REMINDERS !== "enabled" || !mailProvider(env))
    return result;
  const users = await store().list("users", { active: true, role: "student" }, "created", 0, {
    _id: 1,
    remindersAt: 1,
  });
  for (const { _id, remindersAt } of users) {
    if (!remindersAt) continue;
    const user = await store().get("users", _id);
    if (!optedIn(user)) continue;
    const recent = await store().list("attempts", { owner: _id }, "submitted", 100, {
      submitted: 1,
      mode: 1,
    });
    const key = reminderFor(user, recent, now);
    if (!key) continue;
    const draft = await store().get(collection("drafts", env), key);
    if (draft?.state !== "approved" || draft.kind !== "email") continue;
    const { week } = periods(now);
    const id = _id + "/" + key + "/" + (key === "correo-4" ? week : remindersAt);
    const ledger = collection("mail", env);
    if (
      !(await store().insertMissing(ledger, [{ _id: id, state: "reserved", created: now, v: 1 }]))
    )
      continue;
    let state = "suppressed";
    try {
      const [current, review] = await Promise.all([
        store().get("users", _id),
        store().get(collection("drafts", env), key),
      ]);
      if (
        optedIn(current) &&
        current.remindersAt === remindersAt &&
        review?.state === "approved" &&
        review.v === draft.v &&
        (await marketingActive(env))
      ) {
        state = (await send(message(review, current, env), env)) ? "sent" : "failed";
      }
    } catch {
      state = "failed";
    }
    await store().save(ledger, { _id: id, state, created: now }, 1);
    if (state === "sent" || state === "failed") result[state]++;
  }
  return result;
}
