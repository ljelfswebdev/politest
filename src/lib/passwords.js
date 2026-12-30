import { deployment } from "./deployment.js";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { RequestError } from "./request-error.js";

const derive = promisify(scrypt);
const params = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const weak = new RequestError("Esta contraseña es demasiado común. Elige otra.");

export async function screenPassword(password, send = fetch) {
  if (typeof password !== "string" || [...password].length < 15 || [...password].length > 256)
    throw new RequestError("Escribe una contraseña de 15 a 256 caracteres.");
  const compact = password.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (
    !password.trim() ||
    /^(.{1,8})\1+$/su.test(password) ||
    /^(?:password|contraseña|contrasena|qwerty|politest|letmein|admin|1234567890)+\d*$/.test(
      compact,
    )
  )
    throw weak;
  if (
    (process.env.NODE_ENV !== "production" && deployment() !== "production") ||
    process.env.POLITEST_DISABLE_EXTERNAL === "1"
  )
    return;

  // SHA-1 is used only for the range lookup. Never send the password or the full digest.
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  let rows;
  try {
    const response = await send("https://api.pwnedpasswords.com/range/" + digest.slice(0, 5), {
      headers: { "Add-Padding": "true" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error();
    rows = (await response.text()).trim().split(/\r?\n/);
    if (!rows.every((row) => /^[A-F0-9]{35}:\d+$/i.test(row))) throw new Error();
  } catch {
    throw new RequestError("No se pudo comprobar la contraseña. Inténtalo de nuevo.", 503);
  }
  if (
    rows.some(
      (row) => row.slice(0, 35).toUpperCase() === digest.slice(5) && Number(row.slice(36)) > 0,
    )
  )
    throw weak;
}

export async function hashPassword(password) {
  await screenPassword(password);
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64, params);
  return ["scrypt-v1", salt, key.toString("hex")].join("$");
}

export async function matchesPassword(password, stored) {
  if (typeof password !== "string" || !password || password.length > 512) return false;
  // Existing bcrypt credentials were limited to 72 UTF-8 bytes.
  if (stored?.startsWith("$2"))
    return Buffer.byteLength(password) <= 72 && bcrypt.compare(password, stored);
  const [, salt, digest] = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored) || [];
  // Keep the expensive derivation on the missing-account path as well.
  const key = await derive(password, salt || "0".repeat(32), 64, params);
  return !!digest && timingSafeEqual(key, Buffer.from(digest, "hex"));
}
