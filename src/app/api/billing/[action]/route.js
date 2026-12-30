import { billingMode, checkoutEnabled } from "@/lib/billing/config";
import { endpoint } from "@/lib/api";
import { requireVerified } from "@/lib/auth";
import { checkout, pendingCheckout, portal, reconcile, stripeClient } from "@/lib/billing/stripe";
import { hasPaidPlus } from "@/lib/billing/access";
import { RequestError } from "@/lib/request-error";

export const POST = endpoint(
  async ({ user, params, body }) => {
    if (!billingMode()) throw new RequestError("Pagos desactivados.", 409);
    requireVerified(user);
    if (!user.active || (user.role !== "student" && !user.billing?.customer))
      throw new RequestError("Acceso restringido.", 403);
    const action = params.action;
    if (action === "checkout" || action === "resume") {
      if (user.role !== "student") throw new RequestError("Acceso restringido.", 403);
      if (!checkoutEnabled()) throw new RequestError("Nuevas suscripciones en pausa.", 409);
      if (action === "checkout") return checkout(user, undefined, body.period);
      return pendingCheckout(user, false, await stripeClient());
    }
    if (action === "portal") return portal(user, body.cancel === true);
    if (action === "status") {
      const u = user.billing?.customer ? await reconcile(user, await stripeClient()) : user;
      return { active: hasPaidPlus(u), pending: !!u.billing?.pending };
    }
    if (action === "abandon") return pendingCheckout(user, true, await stripeClient());
    throw new RequestError("Acción no válida.", 404);
  },
  { group: "billing", limit: 25 },
);
