import { createHash } from "node:crypto";
import { store } from "../db.js";
import { check, collection, periods, marketingActive } from "./control.js";
import { siteFields } from "../admin/site.js";
export const events = ["visit", "start", "finish", "register", "return", "plus"];
const origins = ["instagram", "email", "partner"];
export async function signal(
  { source, campaign, event, token },
  env = process.env,
  now = Date.now(),
) {
  if (!(await marketingActive(env))) return { ok: true, recorded: false };
  check(
    origins.includes(source) &&
      events.includes(event) &&
      typeof campaign === "string" &&
      /^[a-z0-9-]{1,80}$/.test(campaign) &&
      typeof token === "string" &&
      /^[a-f0-9-]{36}$/.test(token),
  );
  const key =
    source === "partner"
      ? await store().get(collection("leads", env), campaign)
      : (await store().get(collection("drafts", env), campaign)) ||
        (await siteFields()).campaign?.find((d) => d.id === campaign);
  check(
    key &&
      (source === "partner"
        ? !["blocked", "closed"].includes(key.stage)
        : key.kind === (source === "instagram" ? "social" : "email")),
    "Campaña no disponible.",
    404,
  );
  const day = periods(now).day;
  const id = createHash("sha256")
    .update([source, campaign, day, token, event].join("/"))
    .digest("hex");
  const count = await store().insertMissing(collection("signals", env), [
    { _id: id, source, campaign, event, created: now, expireAt: new Date(now + 90 * 86400000) },
  ]);
  return { ok: true, recorded: !!count };
}
export function totals(rows) {
  const result = new Map();
  for (const { campaign, source, event } of rows) {
    const k = source + "/" + campaign;
    if (!result.has(k))
      result.set(k, { campaign, source, ...Object.fromEntries(events.map((e) => [e, 0])) });
    result.get(k)[event]++;
  }
  return [...result.values()];
}
