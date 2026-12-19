import { randomUUID } from "node:crypto";
import { store } from "./db.js";
import { mail, mailReady } from "./mail.js";

export async function notifySecurity(to, subject, message) {
  if (!to || !mailReady()) return;
  await mail(to, subject, message).catch(() => console.error("security_mail_failed"));
}

export async function alertOwner(event) {
  console.warn(JSON.stringify({ level: "warn", event }));
  const to = process.env.SECURITY_ALERT_EMAIL || process.env.CONTACT_RECIPIENT_EMAIL;
  if (!to || !mailReady()) return;
  // Deduplicate across instances. Only fixed event codes go to logs and email.
  const bucket = Math.floor(Date.now() / 900000);
  try {
    await store().save("securityAlerts", {
      _id: event + ":" + bucket,
      expireAt: new Date(Date.now() + 86400000),
    });
  } catch (error) {
    if (error.status !== 409) console.error("security_alert_store_unavailable");
    return;
  }
  await notifySecurity(
    to,
    "Alerta de seguridad",
    "Revisa el registro de seguridad de Politest.\n" + event,
  );
}

export async function audit(event, actor, outcome, target, detail) {
  await store().save("securityEvents", {
    _id: randomUUID(),
    created: Date.now(),
    expireAt: new Date(Date.now() + 90 * 86400000),
    event,
    actor: actor?._id || null,
    role: actor?.role || null,
    outcome,
    target: typeof target === "string" && /^[\w-]{1,100}$/.test(target) ? target : null,
    detail,
  });
}
