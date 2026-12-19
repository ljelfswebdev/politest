import { RequestError } from "../request-error.js";
import { can, roles } from "./definitions.js";
import { audit, alertOwner } from "../security-events.js";
import { matchesPassword } from "../passwords.js";
import { requiresConfirmation } from "../security-policy.js";
import { opaqueKey } from "../request-security.js";
import { rateLimit } from "../rate-limit.js";

export function isStaff(user) {
  return (
    !!user?.active &&
    !!user.verifiedAt &&
    Object.hasOwn(roles, user.role) &&
    user.role !== "student"
  );
}

export async function confirmStaff(user, body) {
  if (!isStaff(user)) throw new RequestError("Acceso restringido.", 403);
  const { confirmationPassword, confirmed } = body;
  delete body.confirmationPassword;
  if (confirmed !== true || !confirmationPassword)
    throw new RequestError("Confirma esta operación con tu contraseña.", 403);
  const rate = await rateLimit({ key: opaqueKey("reauth", user._id), limit: 6, windowMs: 300000 });
  if (!rate.allowed) {
    await alertOwner("reauth_limit");
    throw new RequestError("Demasiados intentos.", 429);
  }
  if (!(await matchesPassword(confirmationPassword, user.password)))
    throw new RequestError("La contraseña actual es incorrecta.", 403);
  await rate.release?.();
}

export async function adminOperation(input, fn) {
  const { user, body, params, request } = input;
  if (!isStaff(user)) throw new RequestError("Acceso restringido.", 403);
  const operation =
    params.action || (params.id ? "asset" : new URL(request.url).pathname.split("/").pop());
  if (
    ![
      "lookup",
      "site",
      "submission",
      "tier",
      "role",
      "export",
      "backup",
      "asset",
      "cover",
      "marketing",
      "blog",
      "resolve",
      "workflow",
      "commit",
      "preview",
    ].includes(operation)
  )
    throw new RequestError("Operación desconocida.", 404);
  const event = "admin." + operation;
  const target = body.id || body._id || params.id;
  const action = operation === "role" ? body.role : operation === "tier" ? body.tier : body.action;
  const detail = typeof action === "string" && /^[a-z-]{1,24}$/.test(action) ? action : undefined;
  const download = ["backup", "export"].includes(operation);
  if (download || operation === "asset" || body.action === "suggest") {
    const video =
      operation === "asset" && new URL(request.url).searchParams.get("format") === "mp4";
    const rate = await rateLimit({
      key: opaqueKey("resource", video ? "video" : operation, user._id),
      limit: operation === "asset" && !video ? 60 : 5,
      windowMs: 60000,
    });
    if (!rate.allowed) {
      await alertOwner("staff_download_limit");
      throw new RequestError("Demasiadas solicitudes.", 429);
    }
  }
  if (request.method === "GET" && !download && operation !== "asset") return fn(input);
  try {
    if (download && request.method !== "POST") throw new RequestError("Confirma la descarga.", 403);
    if (["tier", "role", "backup", "site"].includes(operation) && !can(user, "settings"))
      throw new RequestError("Acceso restringido.", 403);
    if (requiresConfirmation("admin/" + operation, body.action)) {
      await confirmStaff(user, body);
      await audit(event, user, "confirmed", target, detail);
    }
    const result = await fn(input);
    await audit(event, user, "success", target, detail);
    if (
      operation === "role" ||
      operation === "tier" ||
      operation === "backup" ||
      (operation === "export" && !body.id)
    )
      await alertOwner("admin_" + operation);
    return result;
  } catch (error) {
    await audit(event, user, "failure", target, detail);
    throw error;
  }
}
