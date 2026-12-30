import Link from "@/components/SiteLink";
import Icon from "./ui/Icon";
import FaqItem from "./ui/FaqItem";
import { Action, Label, Section, IconTile, Tag } from "./ui/Shared";
import { hasPlus, tierOverride } from "@/lib/billing/access";
import { checkoutEnabled } from "@/lib/billing/config";
import PlusPrices from "./PlusPrices";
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
export function Plans({ data, user, compact = false }) {
  const plus = hasPlus(user);
  const managed = tierOverride(user) !== "auto";
  const selling = checkoutEnabled();
  const {
    lessons,
    papers,
    settings: { pricing: c },
  } = data;
  return (
    <div className="mx-auto grid w-full max-w-[1000px] items-start gap-6 md:grid-cols-[0.85fr_1.15fr]">
      {[false, true].map((paid) => {
        const ts = lessons.filter((t) => paid || t.access === "free"),
          ps = papers.filter((p) => paid || p.access === "free");
        const Heading = compact ? "h3" : "h2";
        return (
          <article
            key={String(paid)}
            className={
              paid
                ? "motion-card grid min-w-0 gap-5 rounded-panel bg-navy p-5 text-white lg:p-8"
                : "panel grid gap-5 p-5 lg:p-8"
            }
          >
            <Heading className="h4">{paid ? c.plusTitle : c.freeTitle}</Heading>
            {paid ? (
              <PlusPrices pricing={c} />
            ) : (
              <p>
                <strong className="h2">0 €</strong>
              </p>
            )}
            <ul className="grid gap-3">
              {[
                c.lessonCount.replace("{n}", ts.length),
                c.questionCount.replace(
                  "{n}",
                  ts.reduce((n, t) => n + t.count, 0),
                ),
                c.paperCount.replace("{n}", ps.length),
                ...(data.settings.studio
                  ? [
                      data.settings.studio.cardCount.replace(
                        "{n}",
                        data.settings.vocabulary
                          .filter((d) => paid || d.access === "free")
                          .reduce((n, d) => n + d.cards.length, 0),
                      ),
                    ]
                  : []),
                c.attempts,
                c.progress,
              ].map((v) => (
                <li key={v} className="flex items-center gap-2">
                  <Icon name="check" className={paid ? "text-tertiary" : "text-secondary"} />
                  {v}
                </li>
              ))}
            </ul>
            {(!paid || !selling) && (
              <p className={"body-small " + (paid ? "text-cloud" : "text-muted")}>
                {paid ? c.plusDetails : c.freeDetails}
              </p>
            )}
            <div className="self-end">
              <Action
                variant={paid ? "gold" : "outline"}
                href={
                  !paid
                    ? "/gramatica?acceso=free"
                    : managed || plus || selling
                      ? "/mi-cuenta/suscripcion"
                      : compact
                        ? "/precios"
                        : c.interestLink || "/contacto"
                }
              >
                {!paid
                  ? c.freeButton
                  : managed || plus
                    ? "Ver mi acceso"
                    : compact || selling
                      ? c.plusButton
                      : c.interestButton || c.plusButton}
              </Action>
            </div>
          </article>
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
