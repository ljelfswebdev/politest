import { requireUser } from "./require-user.js";
import { siteOrigin } from "./site-origin.js";
import { mail, mailReady } from "./mail.js";
import { getAdminPath } from "./admin-path.js";
import { cookies } from "next/headers.js";
import { cache } from "react";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { hashPassword, matchesPassword } from "./passwords.js";
import { audit, notifySecurity, alertOwner } from "./security-events.js";
import {
  guestLifetime,
  sessionValid,
  newSession,
  activeSessions,
  revokeSession,
} from "./sessions.js";
import { store, update } from "./db.js";
import { RequestError } from "./request-error.js";
import { history } from "./learning/attempts.js";
import { readPublished } from "./admin/catalogue.js";
import { preferences, safeNext } from "./learning/constants.js";
import { hasBillingActivity } from "./billing/access.js";

export { hashPassword };
export const demo = process.env.NODE_ENV === "development" && process.env.POLITEST_DEMO === "1";
export const siteUrl = () => siteOrigin();
export const options = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure:
    siteUrl().startsWith("https:") ||
    (process.env.NODE_ENV === "production" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(new URL(siteUrl()).hostname)),
  maxAge: 2592000,
};
const cookieName = "politest_session",
  guestName = "politest_guest";
const token = () => randomBytes(32).toString("hex");
export function sign(s) {
  if ((process.env.AUTH_SECRET || "").length < 32) throw Error("AUTH_SECRET missing");
  return createHmac("sha256", process.env.AUTH_SECRET).update(s).digest("hex");
}
async function guestId(key, consume = false) {
  if (!key) return null;
  const id = sign("guest-" + key);
  const row = consume ? await store().consume("sessions", id) : await store().get("sessions", id);
  return row?.guest && row.expireAt > Date.now() ? "guest:" + id : null;
}
export const session = cache(async () => {
  const jar = await cookies();
  const key = jar.get(cookieName)?.value;
  if (key) {
    const s = await store().sessionWithUser(sign(key));
    const u = s?.user;
    const now = Date.now();
    if (sessionValid(s, u, now)) {
      if (now - s.lastSeen < 60000 || (await store().touchSession(s._id, now)))
        return { user: u, owner: u._id, sessionId: s._id };
    }
  }
  return { user: null, owner: await guestId(jar.get(guestName)?.value) };
});
export const publicCatalogue = cache(readPublished);
export const studyHistory = cache(async () => history((await session()).owner));
export async function ensureOwner() {
  const { owner } = await session();
  if (owner) return owner;
  const key = token();
  const id = sign("guest-" + key);
  await store().save("sessions", {
    _id: id,
    guest: true,
    expireAt: new Date(Date.now() + guestLifetime),
  });
  (await cookies()).set(guestName, key, { ...options, maxAge: undefined });
  return "guest:" + id;
}
export async function login(user, claim, agent) {
  const jar = await cookies();
  const existing = jar.get(cookieName)?.value;
  const key = token();
  const from = await guestId(jar.get(guestName)?.value, true);
  if (from && claim) {
    const diagnostic = (await history(from)).find((a) => a.mode === "diagnostic");
    await store().claim(from, user._id);
    if (diagnostic)
      await update("users", user._id, (u) => ({
        ...u,
        route: diagnostic.route,
        examDate: diagnostic.examDate || "",
      }));
  }
  const { duration, unfamiliar } = await newSession(sign(key), user, agent);
  if (user.role !== "student" || unfamiliar) {
    await audit("login", user, "success", null, unfamiliar ? "new_device" : undefined);
    if (user.verifiedAt)
      await notifySecurity(
        user.email,
        "Inicio de sesión",
        "Si no has iniciado sesión, cambia tu contraseña y cierra las demás sesiones.",
      );
    if (user.role !== "student" && unfamiliar) await alertOwner("staff_new_device");
  }
  if (existing) await store().remove("sessions", { _id: sign(existing) });
  jar.set(cookieName, key, { ...options, maxAge: duration });
  jar.delete(guestName);
}
export async function logout() {
  const jar = await cookies(),
    key = jar.get(cookieName)?.value;
  if (key) await store().remove("sessions", { _id: sign(key) });
  await guestId(jar.get(guestName)?.value, true);
  jar.delete(cookieName);
  jar.delete(guestName);
}
export { requireUser };
export function validEmail(input) {
  if (typeof input !== "string" || /[,;<>\\"]/.test(input))
    throw new RequestError("Comprueba tu correo.");
  const email = input.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)
    throw new RequestError("Comprueba tu correo.");
  return email;
}
export function requireVerified(user) {
  requireUser(user);
  if (!user.verifiedAt) throw new RequestError("Verifica tu correo para continuar.", 403);
  return user;
}
export async function createUser(input, admin = false) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 65) throw new RequestError("Escribe tu nombre.");
  const email = validEmail(input.email);
  const password = await hashPassword(input.password);
  const verifiedAt = admin ? Date.now() : null;
  const u = {
    _id: randomUUID(),
    name,
    email,
    password,
    verifiedAt,
    active: true,
    version: 1,
    role: admin ? "admin" : "student",
    route: "unknown",
    zone: "Europe/Madrid",
    preference: "es",
    goal: 4,
    bookmarks: [],
    created: Date.now(),
  };
  try {
    return await store().save("users", u);
  } catch (e) {
    if (e.status === 409)
      throw new RequestError(
        "No ha sido posible crear la cuenta. Prueba a recuperar tu contraseña.",
        409,
      );
    throw e;
  }
}
async function sendLink(user, kind) {
  // Local QA accounts have no deliverable mailbox. They stay unverified.
  if (
    !mailReady() ||
    (process.env.NODE_ENV === "development" && user.email.endsWith("@example.test"))
  )
    return false;
  const key = token(),
    path = kind === "reset" ? "restablecer" : "verificar";
  const signed = sign(key);
  const saved = await update("users", user._id, (u) => {
    if (!u.active || u.version !== user.version || u.email !== user.email) return null;
    return { ...u, [kind]: { key: signed, expires: Date.now() + 1800000 } };
  });
  if (saved[kind]?.key !== signed) return false;
  return mail(
    user.email,
    kind === "reset" ? "Restablece tu contraseña" : "Verifica tu correo",
    "Este enlace dura 30 minutos y solo se puede usar una vez.\n" +
      siteUrl() +
      "/" +
      path +
      "#token=" +
      key,
  );
}
export function constantMatch(a, b) {
  return (
    typeof a === "string" &&
    typeof b === "string" &&
    b.length >= 12 &&
    timingSafeEqual(Buffer.from(sign(a)), Buffer.from(sign(b)))
  );
}
// Change both credentials and the session version in the same versioned write.
async function replacePassword(user, password) {
  const next = { ...user, password: await hashPassword(password), version: user.version + 1 };
  delete next.reset;
  delete next.passkeys;
  const saved = await store().save("users", next, user.v);
  await audit("password_changed", user, "success");
  await notifySecurity(
    user.email,
    "Contraseña actualizada",
    "Se han cerrado las sesiones anteriores y eliminado las claves de acceso. Si no has sido tú, recupera tu cuenta.",
  );
  return saved;
}
function confirmPassword(input, message = "Las contraseñas nuevas no coinciden.") {
  if (typeof input.password !== "string" || input.password !== input.confirmPassword)
    throw new RequestError(message);
}
export async function authenticate(
  action,
  input,
  current,
  { agent, sessionId, defer = (fn) => fn() } = {},
) {
  const db = store(),
    next = safeNext(input.next);
  if (action === "logout") {
    await logout();
    return { next: "/" };
  }
  if (action === "register") {
    confirmPassword(input, "Las contraseñas no coinciden.");
    let created;
    try {
      created = await createUser(input);
    } catch (error) {
      if (error.status !== 409) throw error;
    }
    if (created)
      await defer(() =>
        sendLink(created, "verify").catch(() => console.warn("verification_delivery_failed")),
      );
    return {
      message:
        "Si la cuenta es nueva, recibirás un enlace de verificación cuando el correo esté disponible. Ya puedes intentar iniciar sesión o recuperar tu contraseña.",
    };
  }
  if (["login", "forgot"].includes(action)) {
    const [u] = await db.list(
      "users",
      { email: validEmail(input.email), active: true },
      "created",
      1,
    );
    if (action === "forgot") {
      if (!mailReady())
        throw new RequestError("La recuperación por correo aún no está activa.", 503);
      // Keep the public reply identical. Never log the address, password or link.
      if (u)
        await defer(() =>
          sendLink(u, "reset").catch(() => {
            console.warn("Politest · password_reset_delivery_failed");
          }),
        );
      return {
        message:
          "Si tu cuenta existe y el correo está activo, recibirás un enlace de recuperación.",
      };
    }
    if (!(await matchesPassword(input.password, u?.password)) || !u) {
      if (input.staff || (u && u.role !== "student")) await audit("login", u, "failure");
      throw new RequestError("El correo o la contraseña no son correctos.", 401);
    }
    if (input.staff && u.role === "student") {
      await audit("login", u, "denied");
      throw new RequestError("Esta cuenta no tiene acceso al panel.", 403);
    }
    if (u.role !== "student") requireVerified(u);
    await login(u, u.role === "student", agent);
    return { next };
  }
  if (["verify", "reset"].includes(action)) {
    if (typeof input.token !== "string" || !input.token) throw new RequestError("Falta el enlace.");
    const [u] = await db.list(
      "users",
      { [action + ".key"]: sign(input.token), active: true },
      "created",
      1,
    );
    if (!u || !(u[action]?.expires > Date.now()))
      throw new RequestError("El enlace ha caducado o ya se usó.");
    if (action === "reset") {
      // Previously issued reset forms only sent the password and token.
      if (input.confirmPassword !== undefined) confirmPassword(input);
      await replacePassword(u, input.password);
      const path = u.role === "student" ? "/login" : "/" + getAdminPath() + "/login";
      return { next: path + "?restablecida=1" };
    }
    delete u.verify;
    await db.save("users", { ...u, verifiedAt: Date.now() }, u.v);
    return { next: "/mi-cuenta" };
  }
  const user = requireUser(current);
  if (action === "sessions") return { sessions: await activeSessions(user, sessionId) };
  if (action === "revoke") {
    await revokeSession(user, input.handle);
    await audit("session_revoked", user, "success");
    return { ok: true };
  }
  if (action === "logout-all") {
    await update("users", user._id, (u) => ({ ...u, version: u.version + 1 }));
    await db.remove("sessions", { owner: user._id });
    await logout();
    await audit("logout_all", user, "success");
    return { next: "/" };
  }
  if (action === "password") {
    requireVerified(user);
    const { currentPassword, password } = input;
    if (!(await matchesPassword(currentPassword, user.password)))
      throw new RequestError("La contraseña actual es incorrecta.", 403);
    confirmPassword(input);
    if (password === currentPassword)
      throw new RequestError("Elige una contraseña distinta de la actual.");
    const saved = await replacePassword(user, password);
    // Only this browser gets a fresh session. Leave guest attempts and billing untouched.
    await login(saved, false, agent);
    return { message: "Contraseña actualizada. Se han cerrado las demás sesiones." };
  }
  if (action === "resend") {
    if (user.verifiedAt) throw new RequestError("El correo ya está verificado.");
    if (!(await sendLink(user, "verify")))
      throw new RequestError("El envío de correo aún no está disponible.");
    return { message: "Revisa tu bandeja de entrada." };
  }
  if (action === "profile") {
    const { route, examDate, preference, zone, goal } = input;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    const { profiles } = await publicCatalogue();
    if (
      !name ||
      name.length > 65 ||
      !["unknown", ...profiles.map((p) => p.id)].includes(route) ||
      typeof preference !== "string" ||
      !Object.hasOwn(preferences, preference) ||
      !["number", "string"].includes(typeof goal) ||
      (examDate !== undefined && typeof examDate !== "string") ||
      !["Europe/Madrid", "Atlantic/Canary"].includes(zone) ||
      !Number.isInteger(+goal) ||
      +goal < 1 ||
      +goal > 7 ||
      (examDate && (!/^\d{4}-\d\d-\d\d$/.test(examDate) || isNaN(Date.parse(examDate))))
    )
      throw new RequestError("Revisa los datos del perfil.");
    await db.save(
      "users",
      { ...user, name, route, examDate, preference, zone, goal: +goal },
      user.v,
    );
    return { message: "Perfil actualizado." };
  }
  if (action === "bookmark") {
    const { lessons } = await publicCatalogue();
    if (!lessons.some((t) => t.id === input.id)) throw new RequestError("Tema desconocido.");
    const u = await update("users", user._id, (u) => ({
      ...u,
      bookmarks: u.bookmarks.includes(input.id)
        ? u.bookmarks.filter((id) => id !== input.id)
        : [...u.bookmarks, input.id],
    }));
    return { saved: u.bookmarks.includes(input.id) };
  }
  if (action === "delete") {
    if (user.role !== "student" || hasBillingActivity(user))
      throw new RequestError(
        "Cierra la suscripción y espera a que termine el acceso o contacta con el equipo.",
      );
    if (!(await matchesPassword(input.password, user.password)))
      throw new RequestError("Contraseña incorrecta.");
    if (input.confirmed !== true) throw new RequestError("Confirma la eliminación.");
    await db.save("users", { ...user, active: false, version: user.version + 1 }, user.v);
    for (const name of ["sessions", "attempts", "reports", "challenges"])
      await db.remove(name, { owner: user._id });
    for (const env of ["production", "sandbox"])
      await db.remove("marketing_" + env + "_mail", { _id: { $regex: "^" + user._id + "/" } });
    await db.remove("securityEvents", { actor: user._id });
    await db.remove("securityEvents", { target: user._id });
    await db.remove("users", { _id: user._id });
    await logout();
    return { next: "/" };
  }
  throw new RequestError("Acción desconocida.", 404);
}
