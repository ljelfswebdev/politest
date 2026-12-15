import Link from "@/components/SiteLink";
import Icon from "./ui/Icon";
import FaqItem from "./ui/FaqItem";
import { Action, Label, Section, IconTile, Tag } from "./ui/Shared";
import { hasPlus, tierOverride } from "@/lib/billing/access";
import { price } from "@/lib/learning/constants";
export function Comparison({ profiles }) {
  if (profiles.length === 1)
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {profiles[0].parts.map(([part, value, detail]) => (
          <div className="panel grid content-start gap-3 p-6" key={part}>
            <h3 className="h5">{part}</h3>
            <strong className="h3 text-secondary">{value}</strong>
            <p className="text-muted">{detail}</p>
          </div>
        ))}
      </div>
    );
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {profiles.map((r, i) => (
        <Link
          href={"/certificados/" + r.id}
          key={r.id}
          className="panel group grid gap-4 transition hover:border-secondary hover:shadow-lift"
        >
          <div className="flex items-center justify-between">
            <IconTile name={i === 0 ? "building" : "cap"} large />
            <Icon
              className="text-secondary transition group-hover:translate-x-1"
              name="arrow"
              size={26}
            />
          </div>
          <h3 className="h4" lang="en">
            {r.title}
          </h3>
          <p className="text-muted">{r.description}</p>
          <div className="flex flex-wrap gap-2">
            {r.parts.map(([p]) => (
              <Tag key={p} tone="grey">
                {p}
              </Tag>
            ))}
          </div>
        </Link>
      ))}
    </div>
  );
}
export function Faq({ faq, copy }) {
  return (
    <div className="grid gap-6 md:grid-cols-[.8fr_1.2fr] md:gap-16">
      <div className="flex flex-col items-start gap-4">
        <Label>{copy.faqLabel}</Label>
        <h2>{copy.faqTitle}</h2>
        <Link className="text-link" href="/ayuda">
          {copy.helpCentre}
        </Link>
      </div>
      <div>
        {faq.map(([q, a]) => (
          <FaqItem key={q} question={q}>
            {a}
          </FaqItem>
        ))}
      </div>
    </div>
  );
}
export function Plans({ data, user, ready, compact = false }) {
  const plus = hasPlus(user);
  const managed = tierOverride(user) !== "auto";
  const {
    lessons,
    papers,
    settings: { pricing: c },
  } = data;
  return (
    <div className="mx-auto grid w-full max-w-[960px] gap-6 md:grid-cols-2">
      {[false, true].map((paid) => {
        const ts = lessons.filter((t) => paid || t.access === "free"),
          ps = papers.filter((p) => paid || p.access === "free");
        const Heading = compact ? "h3" : "h2";
        return (
          <div
            key={String(paid)}
            className={
              paid
                ? "motion-card grid gap-6 rounded-panel bg-navy p-7 text-white md:p-9"
                : "panel grid gap-6 p-7 md:p-9"
            }
          >
            <Heading className="h4">{paid ? c.plusTitle : c.freeTitle}</Heading>
            <p>
              <strong className="h2">{paid ? price : "0 €"}</strong>
              {paid && " / mes"}
            </p>
            <ul className="grid gap-3">
              {[
                c.lessonCount.replace("{n}", ts.length),
                c.questionCount.replace(
                  "{n}",
                  ts.reduce((n, t) => n + t.count, 0),
                ),
                c.paperCount.replace("{n}", ps.length),
                c.attempts,
                c.progress,
              ].map((v) => (
                <li key={v} className="flex items-center gap-2">
                  <Icon name="check" className={paid ? "text-tertiary" : "text-secondary"} />
                  {v}
                </li>
              ))}
            </ul>
            <p className={"body-small " + (paid ? "text-cloud" : "text-muted")}>
              {paid ? c.plusDetails : c.freeDetails}
            </p>
            <div className="self-end">
              <Action
                variant={paid ? "gold" : "outline"}
                href={
                  !paid
                    ? "/gramatica?acceso=free"
                    : managed || plus
                      ? "/mi-cuenta/suscripcion"
                      : compact
                        ? "/precios"
                        : !ready
                          ? "/simulacros?acceso=free"
                          : user
                            ? "/mi-cuenta/suscripcion"
                            : "/registro?next=/mi-cuenta/suscripcion"
                }
              >
                {!paid
                  ? c.freeButton
                  : managed
                    ? "Ver mi acceso"
                    : plus
                      ? "Gestionar suscripción"
                      : compact
                        ? c.plusButton
                        : ready
                          ? "Desbloquear todo por " + price + "/mes"
                          : "Ver simulacros gratis"}
              </Action>
              {paid && !compact && !ready && !plus && !managed && (
                <p className="mt-3 text-sm text-cloud">
                  Las altas de pago aún no están disponibles.
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function FinalCTA({ copy }) {
  return (
    <Section background="blue" layout="flex flex-wrap items-center justify-between gap-6">
      <h2>{copy.endTitle}</h2>
      <Action variant="gold" href={copy.endLink}>
        {copy.endButton}
      </Action>
    </Section>
  );
}
