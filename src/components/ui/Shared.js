import Link from "../SiteLink";
import Icon from "./Icon";
import MotionSection from "./MotionSection";
const backgrounds = {
  white: "bg-surface",
  pale: "bg-background",
  navy: "bg-navy text-white",
  blue: "bg-brand text-white",
  hero: "relative isolate overflow-hidden bg-night text-white",
};
const pads = {
  small: "py-[var(--section-padding-small)]",
  medium: "py-[var(--section-padding-medium)]",
  large: "py-[var(--section-padding-large)]",
};
export function Section({
  background = "pale",
  spacing = "medium",
  layout = "grid gap-7",
  id,
  label,
  children,
}) {
  return (
    <MotionSection
      aria-label={label}
      id={id}
      className={backgrounds[background] + " " + pads[spacing]}
    >
      <div className="container">
        <div className={layout}>{children}</div>
      </div>
    </MotionSection>
  );
}
export function Brand({ light = false }) {
  return (
    <Link
      href="/"
      aria-label="Politest · Inicio"
      className="inline-flex shrink-0 items-center gap-2 max-[355px]:gap-1 max-[355px]:text-[1.55rem] max-[355px]:[&_svg]:w-7 text-[1.85rem] leading-none font-[850] tracking-[-0.065em] sm:text-[2.05rem]"
    >
      <svg aria-hidden="true" width="37" height="41" viewBox="0 0 40 44" fill="none">
        <path
          className={light ? "fill-white" : "fill-brand"}
          d="M20 1 38 7v11c0 11-7 19-18 25C9 37 2 29 2 18V7Z"
        />
        <path className={light ? "fill-night" : "fill-white"} d="m9 19 4-4 6 6L31 9l4 4-16 16z" />
        <path className="fill-tertiary" d="m12 27 7 7 9-9-2 6-7 7-5-5z" />
      </svg>
      <span>
        Poli<span className={light ? "text-tertiary" : "text-secondary"}>test</span>
      </span>
    </Link>
  );
}
export function Label({ children, light = false }) {
  return (
    <span
      className={
        "section-label inline-flex items-center gap-3 text-[.77rem] leading-5 font-extrabold tracking-[.14em] uppercase " +
        (light ? "text-white" : "text-secondary")
      }
    >
      <svg
        width="25"
        height="16"
        viewBox="0 0 25 16"
        className={light ? "fill-tertiary" : "fill-secondary"}
        aria-hidden="true"
      >
        <path d="M6 1h5L5 15H0zM13 1h5l-6 14H7zM20 1h5l-6 14h-5z" />
      </svg>
      {children}
    </span>
  );
}
export function IconTile({ name, large = false }) {
  return (
    <span
      className={
        "inline-grid shrink-0 place-items-center rounded-xl bg-tint text-secondary " +
        (large ? "size-14" : "size-11")
      }
    >
      <Icon name={name} size={large ? 29 : 23} />
    </span>
  );
}
export function Action({ href, children, variant = "primary", icon = "arrow", size = "" }) {
  const variants = {
    primary: "btn-primary",
    gold: "btn-tertiary",
    outline: "btn-primary-outline",
    light: "btn-light-outline",
    blue: "btn-secondary",
    white: "btn-light",
  };
  return (
    <Link
      href={href}
      className={
        "btn " +
        variants[variant] +
        (size === "large" ? " btn-large" : size === "small" ? " btn-small" : "")
      }
    >
      {children}
      {icon && <Icon name={icon} size={size === "small" ? 17 : 21} />}
    </Link>
  );
}
export function Tag({ children, tone = "blue" }) {
  return (
    <span
      className={
        "inline-flex w-fit items-center gap-1 rounded-md px-2.5 py-1 text-xs leading-5 font-bold " +
        {
          blue: "bg-tint text-secondary",
          gold: "bg-tertiary/25 text-primary",
          grey: "bg-background text-muted",
          green: "bg-success/10 text-success",
          red: "bg-error/10 text-error",
        }[tone]
      }
    >
      {children}
    </span>
  );
}
export function Head({ label, title, children, aside }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <div className="grid min-w-0 gap-3 sm:gap-4">
        {label && <Label>{label}</Label>}
        <h1 className="page-heading">{title}</h1>
        {children && <p className="body-large max-w-[60ch] text-muted">{children}</p>}
      </div>
      {aside}
    </div>
  );
}
export function Empty({ title, children, href, cta }) {
  return (
    <div className="panel grid justify-items-start gap-4">
      <h2 className="h4">{title}</h2>
      {children && <p className="text-muted">{children}</p>}
      {href && (
        <Action href={href} variant="gold">
          {cta}
        </Action>
      )}
    </div>
  );
}
export function Back({ href, children }) {
  return (
    <Link
      className="inline-flex min-h-11 w-fit items-center gap-2 font-bold text-secondary hover:underline"
      href={href}
    >
      <Icon name="back" size={17} />
      {children}
    </Link>
  );
}
