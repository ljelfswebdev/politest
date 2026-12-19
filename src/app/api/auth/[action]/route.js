import { after } from "next/server";
import { endpoint, json } from "@/lib/api";
import { authenticate, validEmail, sign } from "@/lib/auth";
import { rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { alertOwner } from "@/lib/security-events";
import { passkey } from "@/lib/passkeys";
import { RequestError } from "@/lib/request-error";

const limits = new Map([
  ["login", 10],
  ["forgot", 4],
  ["register", 4],
  ["resend", 4],
  ["password", 6],
  ["delete", 5],
]);

export const POST = endpoint(
  async (input) => {
    const {
      body,
      params: { action },
      user,
      sessionId,
      request,
    } = input;
    if (body.website) throw new RequestError("Solicitud no válida.");
    let accountRate;
    if (limits.has(action)) {
      const account = ["login", "register", "forgot"].includes(action)
        ? validEmail(body.email)
        : user?._id;
      if (account) {
        accountRate = await rateLimit({
          key: sign("account/" + action + "/" + account),
          limit: limits.get(action),
          windowMs: 900000,
        });
        if (!accountRate.allowed) {
          await alertOwner("authentication_limit");
          return rateLimitResponse(accountRate);
        }
      }
    }
    if (action.startsWith("passkey-")) return passkey(input);
    const result = await authenticate(action, body, user, {
      sessionId,
      agent: request.headers.get("user-agent"),
      defer: after,
    });
    if (action === "login" || action === "password") await accountRate?.release?.();
    if (["logout", "logout-all", "delete"].includes(action))
      return json(result, 200, { "Clear-Site-Data": '"cache", "storage"' });
    return result;
  },
  { group: "auth", limit: 15, size: 16384 },
);
