"use client";
import Link from "@/components/SiteLink";
import { IconTile, Tag } from "../ui/Shared";
import Icon from "../ui/Icon";

// Send each card's display data once. Initial HTML is still rendered on the server.
export default function CatalogueCards({ items, papers, root, suffix }) {
  return (
    <div className="catalogue-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((t) => (
        <Link
          key={t.slug}
          href={root + "/" + t.slug + suffix}
          className="panel group flex flex-col gap-4 p-6 transition hover:-translate-y-1 hover:border-secondary hover:shadow-lift"
        >
          <div className="flex items-center justify-between">
            <IconTile name={papers ? "paper" : "book"} />
            <Tag tone={t.free ? "blue" : "gold"}>
              {t.locked && <Icon name="lock" size={14} />}
              {t.free ? "Gratis" : "Plus"}
            </Tag>
          </div>
          <div className="grid gap-1">
            <span className="body-small font-semibold text-muted">{t.group}</span>
            <h2 className="h4" lang={papers ? "es" : "en"}>
              {t.title}
            </h2>
            <p className="text-muted">{t.description}</p>
          </div>
          <div className="mt-auto grid gap-3 pt-2">
            {papers ? (
              <p className="body-small">
                {t.detail} min · {t.format || t.total + " preguntas"}
                {t.last ? " · Último " + t.last : ""}
              </p>
            ) : (
              <>
                <p className="body-small">
                  {t.detail} · {t.total} preguntas · {t.done}/4 niveles
                </p>
                <progress aria-label="Niveles completados" max={4} value={t.done} />
              </>
            )}
            <span className="mt-1 flex items-center justify-between font-bold text-secondary">
              {t.locked
                ? "Ver contenido Plus"
                : t.complete
                  ? "Volver a practicar"
                  : papers
                    ? "Ver simulacro"
                    : "Ver tema"}
              <Icon name="arrow" className="transition group-hover:translate-x-1" />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}
