import { fmt, monthlyPrice } from "@/lib/learning/constants";
import { hasPlus, hasPaidPlus, tierOverride } from "@/lib/billing/access";
import { Action, Tag } from "../ui/Shared";

export default function Billing({ user, pricing }) {
  const plus = hasPlus(user),
    manual = tierOverride(user) !== "auto";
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
      {hasPaidPlus(user) && <p>Acceso hasta el {fmt(user.billing.paidThrough, user.zone)}</p>}
      {manual ? (
        <p>El equipo de Politest ha asignado tu plan. Este acceso no genera ningún cobro.</p>
      ) : (
        !plus && (
          <>
            <p>{pricing.freeDetails}</p>
            <h3 className="h4">
              {pricing.plusTitle} · {monthlyPrice(pricing)}/mes
            </h3>
            <p>{pricing.plusDetails}</p>
          </>
        )
      )}
      <div className="flex flex-wrap gap-3">
        <Action href={plus ? "/practicar" : "/gramatica?acceso=free"}>
          {plus ? "Ir a práctica" : pricing.freeButton}
        </Action>
        {!plus && pricing.interestLink && (
          <Action href={pricing.interestLink} variant="outline">
            {pricing.interestButton}
          </Action>
        )}
      </div>
    </div>
  );
}
