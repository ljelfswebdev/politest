import { randomUUID } from "node:crypto";
import { store } from "./db.js";
import { RequestError } from "./request-error.js";

export const staffIdle = 30 * 60000;
export const guestLifetime = 4 * 3600000;
export function sessionValid(row, user, now = Date.now()) {
  return Boolean(
    user?.active &&
    row?.handle &&
    row.lastSeen &&
    row.owner === user._id &&
    row.version === user.version &&
    row.expireAt > now &&
    (user.role === "student" || (user.verifiedAt && row.lastSeen > now - staffIdle)),
  );
}

export function deviceName(agent = "") {
  const platform = /Android|iPhone|iPad|Windows|Macintosh|Linux/.exec(agent)?.[0];
  const browser = /Edg|Firefox|Chrome|Safari/.exec(agent)?.[0];
  return (
    [browser === "Edg" ? "Edge" : browser, platform].filter(Boolean).join(" · ") || "Navegador"
  );
}

export async function newSession(id, user, agent) {
  const created = Date.now();
  const duration = user.role === "student" ? 2592000 : 28800;
  const device = deviceName(agent);
  const previous = await store().list("sessions", { owner: user._id }, "created", 50);
  await store().save("sessions", {
    _id: id,
    handle: randomUUID(),
    owner: user._id,
    version: user.version,
    created,
    lastSeen: created,
    device,
    expireAt: new Date(created + duration * 1000),
  });
  return {
    duration,
    unfamiliar: previous.length > 0 && !previous.some((row) => row.device === device),
  };
}

export async function activeSessions(user, current) {
  const rows = await store().list("sessions", { owner: user._id }, "lastSeen", 100);
  return rows
    .filter((row) => sessionValid(row, user))
    .map((row) => ({
      handle: row.handle,
      current: row._id === current,
      device: row.device,
      lastSeen: row.lastSeen,
    }));
}

export async function revokeSession(user, handle) {
  if (typeof handle !== "string" || !/^[a-f0-9-]{36}$/.test(handle))
    throw new RequestError("Sesión no válida.");
  await store().remove("sessions", { owner: user._id, handle });
}
