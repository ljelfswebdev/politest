import { fmt } from "@/lib/learning/constants";
import PlusPrices from "../PlusPrices";
import { billingMode, checkoutEnabled } from "@/lib/billing/config";
import {
  hasPlus,
  hasPaidPlus,
  hasSubscription,
  termForPrice,
  tierOverride,
} from "@/lib/billing/access";
import { Action, Tag } from "../ui/Shared";
import BillingActions from "./BillingActions";

export default function Billing({ user, pricing, returned }) {
  const plus = hasPlus(user);
  const paid = hasPaidPlus(user);
  const manual = tierOverride(user) !== "auto";
  const billing = user.billing || {};
  const mode = billingMode();
  const selling = checkoutEnabled();
  const student = user.role === "student";
  const pending = !!billing.pending;
  const subscribed = hasSubscription(user);
  const portal = !!(billing.customer && billing.subscription);
  const canBuy = selling && student && !manual && !paid && !subscribed && !pending;
  const term = termForPrice(billing.price);
  const refresh = !!billing.customer && ["portal", "pendiente", "volver"].includes(returned);
  const failed = ["past_due", "unpaid", "incomplete"].includes(billing.status);
  return (
    <div className="panel grid justify-items-start gap-5">
      <Tag tone={plus ? "gold" : "blue"}>{plus ? "Plus" : "Gratis"}</Tag>
      <h2 className="h3">
        {manual
          ? plus
            ? "Acceso Plus de cortesía"
            : "Acceso gratuito asignado"
          : plus
            ? pricing.plusTitle
            : pricing.freeTitle}
      </h2>
      {mode === "test" && <Tag>Stripe · Modo de prueba</Tag>}
      {manual && (
        <p>
          El equipo te ha asignado este plan.{" "}
          {subscribed
            ? "La suscripción de Stripe se gestiona por separado."
            : "Este acceso no genera ningún cobro."}
        </p>
      )}
      {paid && (
        <p>
          {manual ? "Periodo pagado hasta el " : "Acceso hasta el "}
          {fmt(billing.paidThrough, user.zone)}
        </p>
      )}
      {subscribed && term && (
        <p>
          {pricing.plusTitle} · {pricing[term.period + "Label"]} · {pricing[term.period + "Price"]}
        </p>
      )}
      {subscribed && (
        <p>
          {billing.ending
            ? "Renovación cancelada."
            : failed
              ? "Revisa el método de pago en Stripe."
              : paid
                ? "Renovación automática activada."
                : "Estamos esperando la confirmación del pago."}
        </p>
      )}
      {!manual && !plus && !subscribed && !pending && (
        <>
          <p>{pricing.freeDetails}</p>
          {!selling && (
            <div className="grid w-full max-w-xl min-w-0 gap-4 rounded-panel bg-navy p-4 text-white sm:p-6">
              <h3 className="h4">{pricing.plusTitle}</h3>
              <PlusPrices pricing={pricing} />
              <p className="body-small text-cloud">{pricing.plusDetails}</p>
            </div>
          )}
        </>
      )}
      {mode &&
        (canBuy || portal || pending) &&
        (user.verifiedAt ? (
          <BillingActions
            pricing={canBuy ? pricing : null}
            pending={pending}
            resume={student && pending && selling && !manual && !subscribed && !paid}
            portal={portal}
            cancel={subscribed && !billing.ending}
            refresh={refresh}
          />
        ) : (
          <Action href="/mi-cuenta/perfil">Verifica tu correo para continuar</Action>
        ))}
      <div className="flex flex-wrap gap-3">
        <Action href={plus ? "/practicar" : "/gramatica?acceso=free"}>
          {plus ? "Ir a práctica" : pricing.freeButton}
        </Action>
        {!selling && !manual && !plus && pricing.interestLink && (
          <Action href={pricing.interestLink} variant="outline">
            {pricing.interestButton}
          </Action>
        )}
      </div>
    </div>
  );
}
