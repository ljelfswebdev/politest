import {
  RequestError,
  assertTrustedMutation,
  readLimitedJson,
  clientAddress,
  opaqueKey,
} from "./request-security.js";
import { rateLimit, rateLimitResponse } from "./rate-limit.js";
import { adminOperation, isStaff } from "./admin/security.js";
import { alertOwner } from "./security-events.js";
import { session } from "./auth.js";
export function json(value, status = 200, headers = {}) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", ...headers },
  });
}
export function endpoint(
  fn,
  { size = 16384, limit = 120, group = "general", anonymous = false, admin = false } = {},
) {
  return async (request, context) => {
    try {
      const read = request.method === "GET";
      if (!read) {
        assertTrustedMutation(request);
        if (!request.headers.get("origin")) throw new RequestError("Origen no verificado.", 403);
      }
      // Next.js omits params on static routes such as /api/admin/marketing.
      const params = (await context.params) ?? {};
      const scope =
        group === "auth" &&
        ["register", "forgot", "login", "reset", "passkey-login", "passkey-start"].includes(
          params.action,
        )
          ? group + "/" + params.action
          : group;
      const rate = await rateLimit({
        key: opaqueKey(scope, clientAddress(request)),
        limit,
        windowMs: 60000,
      });
      if (!rate.allowed) {
        if (admin || group === "auth") await alertOwner("request_limit");
        return rateLimitResponse(rate);
      }
      const who = anonymous ? {} : await session();
      if (admin && !isStaff(who.user)) throw new RequestError("Acceso restringido.", 403);
      const body = read ? {} : await readLimitedJson(request, size);
      const input = { ...who, params, body, request };
      const value = admin ? await adminOperation(input, fn) : await fn(input);
      return value instanceof Response ? value : json(value);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      await alertOwner("api_unavailable");
      return json(
        { error: "Servicio no disponible. Comprueba la conexión y vuelve a intentarlo." },
        503,
      );
    }
  };
}
