import { fee, monthlyPrice } from "../learning/constants.js";

// Server-side price checks remain independent of editable display text.
export const plusTerms = [
  { period: "monthly", months: 1, amount: fee, priceKey: "STRIPE_PRICE_ID" },
  { period: "quarterly", months: 3, amount: 1299, priceKey: "STRIPE_QUARTERLY_PRICE_ID" },
  { period: "annual", months: 12, amount: 3999, priceKey: "STRIPE_ANNUAL_PRICE_ID" },
];

export const periodFields = {
  quarterlyPrice: ["Three-month total in euros", "Precio total de tres meses en euros"],
  annualPrice: ["Annual total in euros", "Precio total anual en euros"],
  billingPeriod: ["Billing period heading", "Título del periodo de facturación"],
  monthlyLabel: ["Monthly label", "Etiqueta mensual"],
  quarterlyLabel: ["Three-month label", "Etiqueta trimestral"],
  annualLabel: ["Annual label", "Etiqueta anual"],
  bestPrice: ["Best price badge", "Distintivo del mejor precio"],
  savingsLabel: ["Savings · {amount} {percent}", "Ahorro · {amount} {percent}"],
  monthlyEquivalent: ["Monthly equivalent · {price}", "Equivalente mensual · {price}"],
  savingsBasis: ["How savings are calculated", "Cómo se calcula el ahorro"],
};

export function addPeriodFields(pricing) {
  return {
    ...pricing,
    monthlyPrice: monthlyPrice(pricing),
    ...Object.fromEntries(Object.keys(periodFields).map((key) => [key, pricing[key] ?? ""])),
  };
}

export function cents(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,2},\d{2} €$/.test(value)) return 0;
  return Number(value.slice(0, -2).replace(",", ""));
}

const decimal = (value, places) => value.toFixed(places).replace(".", ",");

export function billingPeriods(pricing) {
  const monthly = monthlyPrice(pricing);
  const base = cents(monthly);
  const rows = [{ label: pricing.monthlyLabel, total: monthly, months: 1 }];
  if (!pricing.annualPrice) return rows;

  for (const { months, period } of plusTerms.slice(1)) {
    const total = pricing[period + "Price"];
    const amount = cents(total);
    const regular = base * months;
    const saved = regular - amount;
    rows.push({
      label: pricing[period + "Label"],
      total,
      months,
      equivalent: pricing.monthlyEquivalent.replace(
        "{price}",
        decimal(Math.round(amount / months) / 100, 2) + " €",
      ),
      savings: pricing.savingsLabel
        .replace("{amount}", decimal(saved / 100, 2) + " €")
        .replace("{percent}", decimal((saved * 100) / regular, 1) + " %"),
    });
  }
  return rows;
}
