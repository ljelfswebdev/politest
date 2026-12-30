import { billingPeriods } from "@/lib/billing/periods";
import Icon from "./ui/Icon";

export default function PlusPrices({ pricing, action }) {
  const periods = billingPeriods(pricing);
  if (!action && periods.length === 1) {
    return (
      <p>
        <strong className="h2">{periods[0].total}</strong> / mes
      </p>
    );
  }

  return (
    <div className="grid w-full min-w-0 gap-2">
      <dl
        aria-label={pricing.billingPeriod}
        className="rounded-xl bg-white/10 text-white tabular-nums"
      >
        {periods.map(({ months, label, total, savings, equivalent }) => {
          const annual = months === 12;
          return (
            <div
              key={months}
              className={
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 p-3 sm:p-4 " +
                (annual
                  ? "rounded-xl bg-tertiary/15 ring-1 ring-tertiary ring-inset"
                  : "border-white/15 first:border-b")
              }
            >
              <dt className="flex flex-wrap items-center gap-2 font-bold">
                {label}
                {annual && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-tertiary px-2 py-1 text-xs font-extrabold text-night">
                    <Icon name="star" size={13} filled />
                    {pricing.bestPrice}
                  </span>
                )}
              </dt>
              <dd className="text-right text-lg">
                <strong>{total}</strong>
              </dd>
              {savings && (
                <dd className="col-span-2 flex flex-wrap items-center justify-between gap-1.5 text-sm">
                  <span
                    className={
                      "rounded-md px-2 py-1 text-[0.8125rem] font-bold " +
                      (annual ? "bg-[#b9f3d4] text-night" : "bg-emerald-100/10 text-emerald-100")
                    }
                  >
                    {savings}
                  </span>
                  <span className={annual ? "font-bold" : "text-cloud"}>{equivalent}</span>
                </dd>
              )}
              {action && (
                <dd className="col-span-2 mt-2">
                  {action({ months, total, label: label || "1 mes" })}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      <p className="text-xs leading-relaxed text-cloud">{pricing.savingsBasis}</p>
    </div>
  );
}
