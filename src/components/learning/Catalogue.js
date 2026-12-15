import SearchForm from "next/form";
import Link from "@/components/SiteLink";
import { IconTile, Empty, Action } from "../ui/Shared";
import Icon from "../ui/Icon";
import CatalogueCards from "./CatalogueCards";
import { stageResult } from "@/lib/learning/progress";
import { stageList, score, routeName, stages } from "@/lib/learning/constants";
import { permitted } from "@/lib/billing/access";
import SelectField from "@/components/ui/SelectField";
function search(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}
export function Catalog({ data, params = {}, history, user, papers = false, bookmarks = false }) {
  const { profiles } = data,
    root = papers ? "/simulacros" : "/gramatica";
  const all = papers ? data.papers : data.lessons;
  const byId = Map.groupBy(
    history.filter((a) => a.submitted),
    (a) => (papers ? a.source : a.topic),
  );
  const counts = new Map();
  function count(t) {
    if (!counts.has(t.id)) {
      const rows = byId.get(t.id) || [];
      counts.set(
        t.id,
        papers ? rows.length : stageList.filter((s) => stageResult(rows, t.id, s).done).length,
      );
    }
    return counts.get(t.id);
  }
  const status = (t) => (papers ? count(t) > 0 : count(t) === stageList.length);
  const needle = search(params.q);
  const items = all.filter(
    (t) =>
      (!bookmarks || user.bookmarks.includes(t.id)) &&
      (!params.acceso || t.access === params.acceso) &&
      (!params.nivel || t.level === params.nivel) &&
      (!params.ruta || t.routes.includes(params.ruta)) &&
      (!params.estado || status(t) === (params.estado === "done")) &&
      (!params.tiempo || (params.tiempo === "short" ? t.minutes <= 25 : t.minutes > 25)) &&
      (!params.etapa || byId.get(t.id)?.some((a) => a.stage === params.etapa)) &&
      (!params.q ||
        search(
          papers ? t.title + " " + t.description : t.title.es + " " + t.title.en + " " + t.module,
        ).includes(needle)),
  );
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const countLabel = papers
    ? items.length === 1
      ? "simulacro"
      : "simulacros"
    : items.length === 1
      ? "tema"
      : "temas";
  return (
    <>
      {!bookmarks && (
        <SearchForm
          key={query}
          action={root}
          className={
            data.settings.exam
              ? "panel grid items-end gap-4 p-5 sm:grid-cols-2 " +
                (papers ? "lg:grid-cols-[2fr_1fr_1fr_auto]" : "lg:grid-cols-[2fr_1fr_1fr_1fr_auto]")
              : "panel grid items-end gap-4 p-5 sm:grid-cols-2 md:grid-cols-3 min-[71.25rem]:grid-cols-[minmax(190px,1.5fr)_minmax(145px,1.05fr)_minmax(160px,1.05fr)_minmax(112px,1fr)_minmax(166px,1.15fr)_auto]"
          }
        >
          <label className="field max-sm:w-full">
            {papers ? "Buscar simulacro" : "Buscar tema"}
            <input
              name="q"
              type="search"
              className="leading-6"
              defaultValue={params.q}
              placeholder={papers ? "Buscar por título…" : "Present perfect, posesivos…"}
            />
          </label>
          {profiles.length > 1 && (
            <SelectField
              name="ruta"
              label="Examen"
              defaultValue={params.ruta}
              choices={{ "": "Todos", ...Object.fromEntries(profiles.map((r) => [r.id, r.short])) }}
            />
          )}
          {papers ? (
            data.settings.exam ? null : (
              <SelectField
                label="Duración"
                name="tiempo"
                defaultValue={params.tiempo}
                choices={{ "": "Todas", short: "Hasta 25 min", long: "Más de 25 min" }}
              />
            )
          ) : (
            <SelectField
              label={data.settings.exam ? "Itinerario" : "Dificultad"}
              name="nivel"
              defaultValue={params.nivel}
              choices={{
                "": data.settings.exam ? "Todos" : "Todas",
                ...Object.fromEntries(all.map((t) => [t.level, t.level])),
              }}
            />
          )}
          <SelectField
            name="acceso"
            label="Acceso"
            defaultValue={params.acceso}
            choices={{ "": "Todos", free: "Gratis", plus: "Plus" }}
          />
          <SelectField
            name="estado"
            label="Progreso"
            defaultValue={params.estado}
            choices={{ "": "Todos", done: "Completados", pending: "Pendientes" }}
          />
          <button className="btn btn-primary">
            <Icon name="search" size={18} />
            Filtrar
          </button>
        </SearchForm>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {items.length} {countLabel}
        </p>
        {query && (
          <Link className="text-link" href={root}>
            Quitar filtros
          </Link>
        )}
      </div>
      {!items.length ? (
        <Empty
          title={bookmarks ? "Todavía no has guardado temas" : "No hay resultados"}
          href={root}
          cta="Ver todo"
        >
          {bookmarks
            ? "Abre una lección y pulsa Guardar para encontrarla aquí."
            : "Prueba con otros filtros."}
        </Empty>
      ) : (
        <CatalogueCards
          papers={papers}
          root={root}
          suffix={query ? "?volver=" + encodeURIComponent(query) : ""}
          items={items.map((t) => ({
            slug: t.slug,
            locked: !permitted(t, user),
            free: t.access === "free",
            group: papers ? routeName(t.routes[0], profiles) : t.module,
            title: papers ? t.title : t.title.en,
            description: papers ? t.description : t.title.es,
            detail: papers ? t.minutes : t.level,
            total: t.count,
            format: papers && data.settings.exam?.player.format,
            done: count(t),
            complete: status(t),
            last: papers && count(t) ? score(byId.get(t.id)[0].score) : "",
          }))}
        />
      )}
    </>
  );
}
export function Locked({ title, pricing, children }) {
  return (
    <div className="panel grid justify-items-start gap-4">
      <IconTile name="lock" large />
      <h2 className="h3">{title} forma parte de Plus</h2>
      <p>{pricing.intro}</p>
      <div className="flex flex-wrap gap-3">
        <Action variant="gold" href="/precios">
          {pricing.plusButton}
        </Action>
        {children}
        <Action variant="outline" href="/gramatica?acceso=free">
          {pricing.freeButton}
        </Action>
      </div>
    </div>
  );
}
export function StageNames() {
  return <p className="body-small text-muted">{Object.values(stages).join(" · ")}</p>;
}
