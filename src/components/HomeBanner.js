import Image from "next/image";
import Link from "@/components/SiteLink";
import { Section, Action, Label } from "./ui/Shared";
import Icon from "./ui/Icon";
import { safeNext } from "@/lib/learning/constants";

export default function HomeBanner({ banner: b, member, person, next, resume, preview = false }) {
  const tokens = { nombre: person, tema: next.title, siguiente: next.text };
  const text = (s) => s.replace(/\{(nombre|tema|siguiente)\}/g, (_, key) => tokens[key] || "");
  const url = (s) => (s === "{siguiente}" ? next.href : safeNext(s, "/"));
  const Heading = preview ? "h2" : "h1";
  const benefits = b.benefits
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <Section
      background="hero"
      spacing="large"
      layout={
        "home-banner flex flex-col items-start justify-center " +
        (preview ? "home-preview" : "min-h-[min(30vw,460px)] max-md:pt-[min(54vw,310px)]")
      }
    >
      <div className="absolute inset-0 -z-20 max-md:max-h-[56%]">
        <Image
          src={b.cover?.url || "/guardia-civil.webp"}
          alt=""
          fill
          fetchPriority={preview ? "auto" : "high"}
          loading={preview ? "lazy" : "eager"}
          sizes="100vw"
          quality={75}
          style={{
            "--banner-position": b.position === "auto" ? undefined : b.position,
            "--banner-mobile": b.mobilePosition === "auto" ? undefined : b.mobilePosition,
          }}
          className="banner-photo object-cover"
        />
      </div>
      <div
        className="absolute inset-0 -z-10 bg-(image:--hero-mobile-shade) md:bg-(image:--hero-shade)"
        aria-hidden="true"
      />
      {b.eyebrow && <Label light>{text(b.eyebrow)}</Label>}
      <Heading className="display hero-heading mt-4 max-w-[12em] max-md:max-w-[13em] md:mt-5">
        {text(b.heading)}
        {b.highlight && (
          <>
            {member ? <br /> : " "}
            <span className={member ? "text-tertiary" : "hero-heading__accent text-tertiary"}>
              {text(b.highlight)}
            </span>
          </>
        )}
        {b.ending && (
          <>
            {" "}
            <span className="hero-heading__ending block">{text(b.ending)}</span>
          </>
        )}
      </Heading>
      <p className="body-large mt-5 max-w-[50ch] text-cloud md:max-w-[52%] lg:max-w-[48ch]">
        {text(b.intro)}
      </p>
      <div className="banner-actions mt-8 flex w-full flex-wrap items-center gap-4 max-sm:gap-3">
        <Action href={url(b.primaryLink)} variant="gold" size="large">
          {text(b.primary)}
        </Action>
        {b.secondary && (
          <Action href={url(b.secondaryLink)} variant="light" icon={null} size="large">
            <Icon name={member ? "chart" : "book"} size={21} />
            {text(b.secondary)}
          </Action>
        )}
      </div>
      {!!benefits.length && (
        <div className="body-small mt-5 flex flex-wrap gap-x-5 gap-y-1 font-medium text-cloud">
          {benefits.map((s, i) => (
            <span className="inline-flex items-center gap-1.5" key={i}>
              <Icon size={17} name="check" className="text-tertiary" />
              {text(s)}
            </span>
          ))}
        </div>
      )}
      {!member && resume && b.resume && (
        <Link href={next.href} className="mt-5 font-bold text-cloud underline underline-offset-4">
          {b.resume} · {next.title}
        </Link>
      )}
    </Section>
  );
}
