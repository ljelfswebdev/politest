import { cookies } from "next/headers.js";
import { randomBytes } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { store } from "./db.js";
import { siteUrl, options, login, sign, logout } from "./auth.js";
import { safeNext } from "./learning/constants.js";
import { RequestError } from "./request-error.js";
import { confirmStaff, isStaff } from "./admin/security.js";
import { audit, notifySecurity } from "./security-events.js";
import { brand } from "./brand.js";

const cookie = "politest_challenge";
const invalid = () => new RequestError("No se pudo verificar la clave de acceso.", 403);

async function begin(register, user, sessionId, rpID) {
  const challengeOptions = register
    ? await generateRegistrationOptions({
        rpID,
        rpName: brand,
        userName: user.email,
        userID: Buffer.from(user._id),
        excludeCredentials: user.passkeys || [],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      })
    : await generateAuthenticationOptions({ rpID, userVerification: "required" });
  const key = randomBytes(32).toString("hex");
  await store().save("challenges", {
    _id: sign("passkey-" + key),
    challenge: challengeOptions.challenge,
    register,
    ...(register ? { owner: user._id, sessionId, version: user.version } : {}),
    expireAt: new Date(Date.now() + 120000),
  });
  (await cookies()).set(cookie, key, { ...options, sameSite: "strict", maxAge: 120 });
  return challengeOptions;
}

export async function passkey({ user, sessionId, body, params, request }) {
  const action = params.action;
  const expectedOrigin = siteUrl();
  const expectedRPID = new URL(expectedOrigin).hostname;
  if (request.headers.get("origin") !== expectedOrigin) throw invalid();
  if (action === "passkey-start") return begin(false, null, null, expectedRPID);
  if (action === "passkey-register" || action === "passkey-remove") {
    await confirmStaff(user, body);
    if (action === "passkey-remove") {
      const next = { ...user, version: user.version + 1 };
      delete next.passkeys;
      await store().save("users", next, user.v);
      await logout();
      await audit("passkeys_removed", user, "success");
      await notifySecurity(
        user.email,
        "Claves eliminadas",
        "Se han eliminado las claves de acceso y cerrado las sesiones.",
      );
      return { next: "/login" };
    }
    if (user.passkeys?.length >= 5) throw new RequestError("Ya hay cinco claves de acceso.");
    return begin(true, user, sessionId, expectedRPID);
  }
  const jar = await cookies();
  const key = jar.get(cookie)?.value;
  if (!key) throw invalid();
  jar.delete(cookie);
  const saved = await store().consume("challenges", sign("passkey-" + key));
  if (!saved || saved.expireAt <= Date.now()) throw invalid();
  const response = body.response;
  if (typeof response?.id !== "string" || !/^[\w-]{1,1400}$/.test(response.id)) throw invalid();
  const verification = {
    response,
    expectedOrigin,
    expectedRPID,
    expectedChallenge: saved.challenge,
    requireUserVerification: true,
  };
  if (saved.register) {
    if (
      action !== "passkey-save" ||
      !isStaff(user) ||
      user.version !== saved.version ||
      user._id !== saved.owner ||
      sessionId !== saved.sessionId ||
      user.passkeys?.length >= 5
    )
      throw invalid();
    const result = await verifyRegistrationResponse(verification).catch(() => null);
    if (!result?.verified) throw invalid();
    const { id, publicKey, counter } = result.registrationInfo.credential;
    const credential = { id, publicKey: Buffer.from(publicKey).toString("base64url"), counter };
    await store().save(
      "users",
      { ...user, passkeys: [...(user.passkeys || []), credential] },
      user.v,
    );
    await audit("passkey_added", user, "success");
    await notifySecurity(
      user.email,
      "Nueva clave de acceso",
      "Se ha añadido una clave de acceso. Si no has sido tú, cambia tu contraseña.",
    );
    return { ok: true };
  }
  if (action !== "passkey-login") throw invalid();
  const [staff] = await store().list("users", { "passkeys.id": response.id }, "created", 1);
  const credential = staff?.passkeys?.find((item) => item.id === response.id);
  const result =
    isStaff(staff) &&
    credential &&
    (await verifyAuthenticationResponse({
      ...verification,
      credential: { ...credential, publicKey: Buffer.from(credential.publicKey, "base64url") },
    }).catch(() => null));
  if (!result?.verified) {
    await audit("passkey_login", staff, "failure");
    throw invalid();
  }
  credential.counter = result.authenticationInfo.newCounter;
  const updated = await store().save("users", staff, staff.v);
  await login(updated, false, request.headers.get("user-agent"));
  return { next: safeNext(body.next) };
}
