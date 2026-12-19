"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import SelectField from "@/components/ui/SelectField";
import { Overview, Inbox, Growth } from "./MarketingGrowth";
import { request } from "@/lib/client";

const primary = "btn btn-small btn-primary",
  secondary = "btn btn-small btn-primary-outline";
const blank = {
  kind: "social",
  design: "quiz",
  link: "/diagnostico",
  state: "draft",
  options: ["", "", "", ""],
  v: 0,
};
function field(key, label, initial = {}, lines = 0, required = false, props = {}) {
  const Control = lines ? "textarea" : "input";
  return (
    <label key={key} className="field">
      {label}
      <Control
        name={key}
        rows={lines || undefined}
        required={required}
        defaultValue={initial[key] ?? ""}
        {...props}
      />
    </label>
  );
}
function Editor({ doc, run, lang, ready, origin, select }) {
  const t = (en, es) => (lang === "en" ? en : es);
  const [kind, set] = useState(doc.kind),
    [design, style] = useState(doc.design || "quiz");
  const [dirty, change] = useState(!doc.id);
  const social = kind === "social",
    quiz = social && design !== "post";
  const ref = { id: doc.id, version: doc.v || 0 };
  const media = "/api/admin/marketing/" + doc.id + "?v=" + doc.v;
  const stage = {
    draft: t("Draft", "Borrador"),
    approved: t("Approved", "Aprobado"),
    posted: t("Published", "Publicado"),
    posting: t("Publishing", "Publicando"),
    uncertain: t("Check Instagram before retrying", "Comprueba Instagram antes de reintentar"),
    transferred: t("Sent to Blog", "En el blog"),
  };
  const link =
    origin +
    doc.link +
    "?utm_source=" +
    (social ? "instagram" : "email") +
    "&utm_campaign=" +
    doc.id;
  function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const options = quiz ? [values.a, values.b, values.c, values.d] : [];
    run({ ...values, ...ref, kind, design, options, action: "save" }, (result) => {
      change(false);
      select(result.id);
    });
  }
  return (
    <div className="panel grid min-w-0 items-start gap-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="h4">
          {doc.day && doc.day + " · "}
          {doc.title || t("New draft", "Nuevo borrador")}
        </h2>
        <strong className="text-sm">
          {dirty ? t("Unsaved", "Sin guardar") : stage[doc.state]}
        </strong>
      </div>
      <form className="grid gap-4" onChange={() => change(true)} onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t("Channel", "Canal")}
            choices={{ social: "Instagram", email: t("Email", "Correo"), article: "Blog" }}
            value={kind}
            disabled={!!doc.id}
            onChange={(v) => {
              set(v);
              change(true);
            }}
          />
          {social && (
            <SelectField
              label={t("Format", "Formato")}
              choices={{
                quiz: t("Carousel", "Carrusel"),
                reel: "Reel",
                post: t("Single image", "Imagen"),
              }}
              value={design}
              onChange={(v) => {
                style(v);
                change(true);
              }}
            />
          )}
          {field(
            "scheduled",
            t("Review date · Madrid", "Fecha de revisión · Madrid"),
            doc,
            0,
            false,
            { type: "date" },
          )}
          {field("title", t("Headline or subject", "Título o asunto"), doc, 0, true, {
            maxLength: 110,
          })}
        </div>
        {social && (
          <>
            {field("card", t("Question or example", "Pregunta o ejemplo"), doc, 2, true, {
              maxLength: 155,
            })}
            {quiz && (
              <div className="grid grid-cols-2 gap-3">
                {["a", "b", "c", "d"].map((k, i) =>
                  field(k, k.toUpperCase(), { [k]: doc.options?.[i] }, 0, true, { maxLength: 54 }),
                )}
              </div>
            )}
            {field(
              "answer",
              t("Correct text, exactly as shown", "Respuesta correcta literal"),
              doc,
              0,
              true,
              { maxLength: 115 },
            )}
            {field("explanation", t("Explanation", "Explicación"), doc, 3, true, {
              maxLength: 180,
            })}
            {field(
              "altText",
              t("Alternative text or transcript", "Texto alternativo o transcripción"),
              doc,
              3,
              true,
            )}
          </>
        )}
        {field(
          "body",
          social ? t("Caption", "Pie de foto") : t("Body", "Texto"),
          doc,
          social ? 5 : 9,
          true,
        )}
        {field("link", t("Practice path", "Ruta de práctica"), doc, 0, true)}
        {field(
          "source",
          t("Source for exam claims", "Fuente de los datos de examen"),
          doc,
          0,
          false,
          { type: "url" },
        )}
        {field("summary", t("Private English summary", "Resumen privado en inglés"), doc, 2)}
        <div>
          <button type="submit" disabled={!dirty} className={primary}>
            {t("Save for review", "Guardar para revisión")}
          </button>
        </div>
      </form>
      {doc.id && !dirty && (
        <>
          <div className="grid gap-3 rounded-xl bg-tint p-4">
            <h3 className="h5">{t("Preview", "Vista previa")}</h3>
            {social && (
              <div className="flex gap-2">
                {(doc.design === "post" ? [1] : [1, 2]).map((i) => (
                  <Image
                    unoptimized
                    key={i}
                    width={1080}
                    height={doc.design === "reel" ? 1920 : 1350}
                    className="h-auto w-[48%] max-w-64 self-start rounded-lg"
                    alt={doc.altText}
                    src={media + "&preview=1&slide=" + i}
                  />
                ))}
              </div>
            )}
            <strong>{doc.title}</strong>
            <p className="whitespace-pre-line wrap-anywhere">{doc.body}</p>
            <a
              className="text-link text-sm wrap-anywhere"
              href={kind === "article" ? doc.link : link}
              target="_blank"
              rel="noreferrer"
            >
              {kind === "article" ? doc.link : link}
            </a>
            {social && (
              <div className="flex flex-wrap gap-2">
                {doc.design === "reel" ? (
                  <a className={secondary} href={media + "&format=mp4"} download>
                    MP4
                  </a>
                ) : (
                  <>
                    <a className={secondary} href={media} download>
                      PNG 01
                    </a>
                    {doc.design === "quiz" && (
                      <a className={secondary} href={media + "&slide=2"} download>
                        PNG 02
                      </a>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {doc.state === "draft" ? (
              <button className={primary} onClick={() => run({ ...ref, action: "approve" })}>
                {t("Approve", "Aprobar")}
              </button>
            ) : (
              <button className={secondary} onClick={() => run({ ...ref, action: "review" })}>
                {t("Return to review", "Volver a revisión")}
              </button>
            )}
            {doc.state === "approved" && social && (
              <>
                {ready.instagram && ready.running && (
                  <button className={primary} onClick={() => run({ ...ref, action: "instagram" })}>
                    {t("Publish now on Instagram", "Publicar ahora en Instagram")}
                  </button>
                )}
                <button className={secondary} onClick={() => run({ ...ref, action: "posted" })}>
                  {t("Mark as posted", "Marcar como publicado")}
                </button>
              </>
            )}
            {["uncertain", "posting"].includes(doc.state) && (
              <button className={secondary} onClick={() => run({ ...ref, action: "posted" })}>
                {t("Confirmed on Instagram", "Confirmado en Instagram")}
              </button>
            )}
            {doc.state === "approved" && kind === "article" && (
              <button className={secondary} onClick={() => run({ ...ref, action: "blog" })}>
                {t("Create Blog draft", "Crear borrador en el blog")}
              </button>
            )}
            {kind === "email" && (
              <button
                className={secondary}
                disabled={!ready.mail}
                onClick={() => run({ ...ref, action: "test" })}
              >
                {t("Send test to my admin email", "Enviar prueba a mi correo de administrador")}
              </button>
            )}
          </div>
          <details>
            <summary className="cursor-pointer font-bold">
              {t("Review history", "Historial de revisión")}
            </summary>
            {doc.history?.map((h) => (
              <p key={h.at}>
                {new Date(h.at).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })} · {h.action}
              </p>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
function Partners({ run, data, t }) {
  const [id, pick] = useState("");
  const lead = data.leads.find((x) => x._id === id) || {};
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="panel grid gap-3">
        <h2 className="h4">{t("Academies and communities", "Academias y comunidades")}</h2>
        <button className={primary} onClick={() => pick("")}>
          {t("Add partner", "Añadir entidad")}
        </button>
        <button
          className={secondary}
          disabled={!data.ready.running || !data.ready.ai || data.usage.prospects >= 10}
          onClick={() => run({ action: "research" })}
        >
          {t("Research academies and accounts", "Buscar academias y perfiles")}
        </button>
        <p className="text-sm">
          {t(
            "Public sources only. Verify the course and get permission before contact.",
            "Solo fuentes públicas. Verifica el curso y solicita permiso antes de contactar.",
          )}
        </p>
        {data.leads.map((row) => (
          <button
            className="border-t border-line py-3 text-left"
            key={row._id}
            onClick={() => pick(row._id)}
          >
            <b>
              {row.name} · {row.city}
            </b>
            <p>
              {row.stage} · {row.next}
              {row.permission ? " ✓" : ""}
            </p>
          </button>
        ))}
      </div>
      <form
        key={id + "-" + lead.v}
        className="panel grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            {
              ...Object.fromEntries(new FormData(e.currentTarget)),
              commission: Number(new FormData(e.currentTarget).get("commission")),
              action: "lead",
              id,
              version: lead.v || 0,
            },
            (r) => pick(r.id),
          );
        }}
      >
        {field("name", t("Name", "Nombre"), lead, 0, true)}
        {field("url", t("Verified website", "Web verificada"), lead, 0, true, { type: "url" })}
        {field("city", t("Region", "Región"), lead, 0, true)}
        {field("email", t("Contact email", "Correo"), lead, 0, false, { type: "email" })}
        {field(
          "permission",
          t("Permission to contact and date", "Permiso de contacto y fecha"),
          lead,
          2,
        )}
        <SelectField
          name="stage"
          label={t("Status", "Estado")}
          defaultValue={lead.stage || "research"}
          choices={{
            research: t("Research", "Pendiente"),
            interested: t("Interested", "Interés"),
            demo: "Demo",
            pilot: t("Trial", "Prueba"),
            won: t("Partner", "Colaboración"),
            closed: t("Closed", "Cerrado"),
            blocked: t("Do not contact", "No contactar"),
          }}
        />
        {field("next", t("Next action date", "Próxima acción"), lead, 0, false, { type: "date" })}
        {field("instagram", "Instagram", lead, 0, false, {
          type: "url",
          placeholder: "https://www.instagram.com/…",
        })}
        {field(
          "commission",
          t("Estimated commission (%)", "Comisión estimada (%)"),
          { commission: lead.commission || 0 },
          0,
          false,
          { type: "number", min: 0, max: 100 },
        )}
        {field("notes", t("Notes", "Notas"), lead, 4)}
        {lead.url && (
          <div className="flex flex-wrap gap-3">
            <a className="text-link" href={lead.url} target="_blank" rel="noreferrer">
              {t("Check source", "Ver fuente")}
            </a>
            {lead.instagram && (
              <a className="text-link" href={lead.instagram} target="_blank" rel="noreferrer">
                Instagram
              </a>
            )}
          </div>
        )}
        {lead.permittedAt && !["blocked", "closed"].includes(lead.stage) && (
          <button
            type="button"
            disabled={!data.ready.ai || !data.ready.running}
            className={secondary}
            onClick={() => run({ action: "compose", id, version: lead.v })}
          >
            {t("Draft collaboration for inbox", "Preparar colaboración en la bandeja")}
          </button>
        )}
        <button className={primary}>{t("Save partner", "Guardar entidad")}</button>
        {lead._id && !["closed", "blocked"].includes(lead.stage) && (
          <p className="text-sm wrap-anywhere">
            {data.origin +
              "/diagnostico?utm_source=partner&utm_campaign=" +
              (lead.code || lead._id)}
          </p>
        )}
      </form>
    </div>
  );
}
export default function Marketing({ data, lang }) {
  const t = (en, es) => (lang === "en" ? en : es);
  const [page, show] = useState("home"),
    [id, pick] = useState(data.docs[0]?.id || ""),
    [filter, choose] = useState("all"),
    [draft, fill] = useState(blank);
  const [notice, set] = useState(""),
    [busy, wait] = useState(false),
    [pending, transition] = useTransition();
  const router = useRouter(),
    { settings: s, ready, usage } = data;
  const doc = data.docs.find((d) => d.id === id) || draft;
  const sections = {
    home: t("Dashboard", "Resumen"),
    calendar: t("Campaigns", "Campañas"),
    growth: t("Instagram growth", "Crecimiento en Instagram"),
    inbox: t("Outreach", "Mensajes"),
    partners: t("Partnerships", "Colaboraciones"),
    metrics: t("Conversions", "Conversiones"),
    jobs: t("Assistant and jobs", "Asistente y tareas"),
  };
  async function run(input, done) {
    if (busy || pending) return;
    if (
      ((input.action === "toggle" && input.enabled) ||
        (input.action === "pause" && !input.paused && s.enabled)) &&
      !window.confirm(
        t(
          "Start the marketing assistant? Drafts and research can use the AI budget. Publications and partner messages still need approval.",
          "¿Activar el asistente? Los borradores y las búsquedas pueden consumir el presupuesto de IA. Las publicaciones y los mensajes a entidades siguen requiriendo aprobación.",
        ),
      )
    )
      return;
    wait(true);
    set("");
    try {
      const res = await request("admin/marketing", input);
      done?.(res);
      if (res.href?.startsWith("mailto:")) window.location.href = res.href;
      set(
        res.state === "failed"
          ? t("Some tasks failed. Check the job log.", "Hay tareas fallidas. Revisa el historial.")
          : res.found != null
            ? t("New prospects", "Nuevos contactos") + " · " + res.found
            : t("Done", "Hecho"),
      );
      transition(() => router.refresh());
    } catch (err) {
      set(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy || pending} className="grid min-w-0 gap-5">
      <div className="flex flex-wrap gap-2">
        {Object.entries(sections).map(([k, title]) => (
          <button
            key={k}
            type="button"
            aria-pressed={page === k}
            className={page === k ? primary : secondary}
            onClick={() => show(k)}
          >
            {title}
          </button>
        ))}
      </div>
      <div
        role="status"
        className="sticky top-3 z-10 rounded-xl bg-tint px-4 py-3 text-sm font-bold"
      >
        {busy || pending
          ? "…"
          : notice ||
            (ready.running
              ? t(
                  "Running · Review required for every post",
                  "En marcha · Revisión de cada publicación",
                )
              : t("Marketing off · Drafts only", "Marketing desactivado · Solo borradores"))}
      </div>
      {page === "home" && (
        <Overview
          {...{ data, run, t, show }}
          open={(d) => {
            choose("all");
            pick(d.id);
            show("calendar");
          }}
        />
      )}
      {page === "inbox" && <Inbox {...{ data, run, t }} />}
      {page === "growth" && <Growth {...{ data, run, t }} />}
      {page === "calendar" && (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(245px,0.55fr)_minmax(0,1fr)]">
          <div className="panel grid gap-3">
            <button
              className={primary}
              onClick={() => {
                fill(blank);
                pick("");
              }}
            >
              {t("New draft", "Nuevo borrador")}
            </button>
            <SelectField
              label={t("Show", "Mostrar")}
              choices={{
                all: t("All", "Todo"),
                social: "Instagram",
                email: t("Email", "Correo"),
                article: "Blog",
                draft: t("Review queue", "Pendientes"),
                approved: t("Approved", "Aprobados"),
                posted: t("Posted", "Publicados"),
              }}
              value={filter}
              onChange={choose}
            />
            <div className="grid max-h-80 gap-2 overflow-y-auto lg:max-h-[76vh]">
              {data.docs
                .filter((d) => filter === "all" || d.kind === filter || d.state === filter)
                .map((d) => (
                  <button
                    className={
                      "grid gap-1 rounded-xl p-3 text-left text-sm " +
                      (d.id === id ? "bg-navy text-white" : "bg-tint")
                    }
                    onClick={() => pick(d.id)}
                    key={d.id}
                  >
                    <span>
                      {d.scheduled || d.day || d.id.slice(0, 10)} · {d.design || d.kind}{" "}
                      {d.state === "approved" ? "✓" : d.state === "posted" ? "✓✓" : ""}
                    </span>
                    <b>{d.title}</b>
                  </button>
                ))}
            </div>
          </div>
          <Editor
            key={(doc.id || "new") + "-" + doc.v}
            doc={doc}
            ready={ready}
            origin={data.origin}
            lang={lang}
            run={run}
            select={pick}
          />
        </div>
      )}
      {page === "partners" && <Partners run={run} data={data} t={t} />}
      {page === "metrics" && (
        <div className="panel grid gap-3">
          <h2 className="h4">
            {t("Last 30 days with consent", "Últimos 30 días con consentimiento")}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm [&_td]:p-3 [&_th]:p-3">
              <thead>
                <tr>
                  {(lang === "en"
                    ? [
                        "Source",
                        "Campaign",
                        "Visits",
                        "Starts",
                        "Completed",
                        "Registrations",
                        "Returns",
                        "Plus",
                        "Paid",
                      ]
                    : [
                        "Origen",
                        "Campaña",
                        "Visitas",
                        "Inicios",
                        "Finalizados",
                        "Altas",
                        "Retornos",
                        "Plus",
                        "Pagos",
                      ]
                  ).map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.stats.map((row) => (
                  <tr key={row.source + row.campaign}>
                    {[
                      "source",
                      "campaign",
                      "visit",
                      "start",
                      "finish",
                      "register",
                      "return",
                      "plus",
                      "buyers",
                    ].map((k) => (
                      <td key={k}>{row[k]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.stats.length && <p>{t("No events yet.", "Todavía no hay eventos.")}</p>}
        </div>
      )}
      {page === "jobs" && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="panel grid gap-4">
            <h2 className="h4">{t("Editorial assistant", "Asistente editorial")}</h2>
            <p className="text-sm">
              {ready.live ? "Production" : "Sandbox"} · Cron {ready.cron ? "✓" : "—"} · AI{" "}
              {ready.ai ? "✓" : "—"} · {t("Reminders", "Recordatorios")}{" "}
              {ready.reminders ? "✓" : "—"}
            </p>
            {!ready.allowed && (
              <p className="rounded-xl bg-tint p-3 text-sm font-bold">
                {t(
                  "Marketing is off. Drafts are available. AI, jobs, tracking and email are disabled.",
                  "Marketing desactivado. Puedes preparar borradores. La IA, las tareas, la medición y los correos están desactivados.",
                )}
              </p>
            )}
            <p>
              {usage.day} · Madrid · USD {(usage.today / 1e6).toFixed(4)} /{" "}
              {(usage.spent / 1e6).toFixed(4)}
            </p>
            <form
              key={s.revision}
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Object.fromEntries(new FormData(e.currentTarget));
                run({
                  action: "preferences",
                  focus: v.focus,
                  daily: +v.daily,
                  monthly: +v.monthly,
                  articles: +v.articles,
                  revision: s.revision,
                });
              }}
            >
              {field("focus", t("Topic override", "Tema prioritario"), s)}
              {field(
                "daily",
                t("Daily cap · US cents", "Máximo diario · céntimos USD"),
                s,
                0,
                true,
                { type: "number", min: 0, max: 50 },
              )}
              {field(
                "monthly",
                t("Monthly cap · US cents", "Máximo mensual · céntimos USD"),
                s,
                0,
                true,
                { type: "number", min: 0, max: 1000 },
              )}
              {field("articles", t("Articles per week", "Artículos por semana"), s, 0, true, {
                type: "number",
                min: 0,
                max: 2,
              })}
              <button className={secondary}>{t("Save limits", "Guardar límites")}</button>
            </form>
            <button
              className={primary}
              disabled={!s.enabled && (!ready.cron || !ready.ai)}
              onClick={() =>
                run({
                  action: "toggle",
                  enabled: !s.enabled,
                  resume: !s.enabled && s.paused,
                  revision: s.revision,
                })
              }
            >
              {s.enabled
                ? t("Stop jobs", "Detener tareas")
                : s.paused
                  ? t("Resume and launch", "Reanudar e iniciar")
                  : t("Launch", "Iniciar")}
            </button>
            <button
              className={secondary}
              disabled={!ready.allowed && s.paused}
              onClick={() => run({ action: "pause", paused: !s.paused, revision: s.revision })}
            >
              {s.paused ? t("Resume", "Reanudar") : t("Pause all", "Pausar todo")}
            </button>
            <form
              className="grid gap-3 border-t border-line pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  { action: "suggest", ...Object.fromEntries(new FormData(e.currentTarget)) },
                  (r) => {
                    fill({ ...blank, ...r.draft });
                    pick("");
                    show("calendar");
                  },
                );
              }}
            >
              <SelectField
                name="kind"
                label={t("Channel", "Canal")}
                choices={{ article: "Blog", social: "Instagram", email: t("Email", "Correo") }}
              />
              {field("topic", t("Brief", "Tema"))}
              <button disabled={!s.enabled || s.paused || !ready.ai} className={secondary}>
                {t("Request AI draft", "Solicitar borrador con IA")}
              </button>
            </form>
          </div>
          <div className="panel grid gap-3">
            <h2 className="h4">{t("Daily review · Madrid", "Revisión diaria · Madrid")}</h2>
            {!data.runs.length && <p>{t("No scheduled work yet.", "Sin tareas programadas.")}</p>}
            {data.runs.map((r) => (
              <div key={r._id} className="grid gap-1 border-t border-line pt-3">
                <b>
                  {r._id} · {r.state}
                </b>
                <p>
                  {r.topic} · {r.design} · {r.level}
                </p>
                {r.errors?.length > 0 && <p role="alert">{r.errors.join(" · ")}</p>}
                {r.found != null && (
                  <p>
                    {t("New prospects", "Nuevos contactos")} · {r.found}
                  </p>
                )}
                {r.report && (
                  <p>
                    {r.report.visits} {t("visits", "visitas")} · {r.report.registrations}{" "}
                    {t("registrations", "altas")} · {r.report.buyers} {t("payments", "pagos")} · €
                    {(r.report.gross / 100).toFixed(2)} MRR
                  </p>
                )}
                {r.article && (
                  <button
                    className="text-link"
                    onClick={() => {
                      pick(r.article);
                      show("calendar");
                    }}
                  >
                    {t("Review article", "Revisar artículo")}
                  </button>
                )}
                {r.draftId && (
                  <button
                    className="text-link justify-self-start"
                    onClick={() => {
                      pick(r.draftId);
                      show("calendar");
                    }}
                  >
                    {r.draftId}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}
