"use client";

const primary = "btn btn-small btn-primary";
const outline = "btn btn-small btn-primary-outline";
const money = (cents) => "€" + (cents / 100).toFixed(2);
const usd = (micro) => "$" + (micro / 1000000).toFixed(4);

export function Overview({ data, run, t, show, open }) {
  const { ready, usage, settings, docs, leads, sales } = data;
  const due = leads.filter(
    (l) =>
      l.permittedAt && l.next && l.next <= usage.day && !["blocked", "closed"].includes(l.stage),
  );
  const dated = docs.filter((d) => d.scheduled && d.state === "draft");
  const tiles = [
    [t("Dated drafts", "Borradores con fecha"), dated.length, "calendar"],
    [t("Partners", "Entidades"), leads.length, "partners"],
    [t("Follow-ups due", "Seguimientos pendientes"), due.length, "partners"],
    [t("Paid subscriptions", "Suscripciones de pago"), sales.paid, "metrics"],
  ];
  return (
    <>
      <div className="panel grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="h4">
            {t("Spain · Guardia Civil English", "España · Inglés Guardia Civil")}
          </h2>
          <button
            className={primary}
            disabled={!settings.enabled && (!ready.cron || !ready.ai)}
            onClick={() =>
              run({
                action: "toggle",
                enabled: !settings.enabled,
                resume: !settings.enabled && settings.paused,
                revision: settings.revision,
              })
            }
          >
            {settings.enabled
              ? t("Stop marketing", "Detener marketing")
              : settings.paused
                ? t("Resume and launch", "Reanudar e iniciar")
                : t("Launch", "Iniciar")}
          </button>
        </div>
        <p>
          {t(
            "Launch creates drafts and researches academies. Each publication and partner email needs your approval. Paid ads are off.",
            "Al iniciar se preparan borradores y se buscan academias. Cada publicación y correo a una entidad requiere tu aprobación. Publicidad de pago desactivada.",
          )}
        </p>
        <div className="flex flex-wrap gap-3 text-sm font-bold">
          {Object.entries({ OpenAI: ready.ai, Cron: ready.cron, Instagram: ready.instagram }).map(
            ([label, on]) => (
              <span key={label}>
                {label} · {on ? t("Configured", "Configurado") : t("Disconnected", "Sin conexión")}
              </span>
            ),
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(([label, value, tab]) => (
            <button
              key={tab + label}
              className="grid content-start gap-1 rounded-xl bg-tint p-4 text-left text-sm"
              onClick={() => show(tab)}
            >
              <b className="text-2xl">{value}</b>
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {t("Today", "Hoy")} · {usd(usage.today)} / ${(settings.daily / 100).toFixed(2)}
          </span>
          <span>
            {t("Month", "Mes")} · {usd(usage.spent)} / ${(settings.monthly / 100).toFixed(2)}
          </span>
          <button className="text-link" onClick={() => show("jobs")}>
            {t("Budget and activity", "Presupuesto y actividad")}
          </button>
        </div>
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="panel grid gap-3">
          <h3 className="h5">{t("Review queue", "Revisión pendiente")}</h3>
          {dated.length === 0 && <p>{t("No dated drafts yet.", "Sin borradores con fecha.")}</p>}
          {dated.slice(0, 12).map((doc) => (
            <button
              className="grid gap-1 border-t border-line py-2 text-left"
              key={doc.id}
              onClick={() => open(doc)}
            >
              <span className="text-sm">
                {doc.scheduled} ·{" "}
                {doc.design === "quiz" ? t("Carousel", "Carrusel") : doc.design || doc.kind}
              </span>
              <strong>{doc.title}</strong>
              <span className="text-sm">{doc.summary}</span>
            </button>
          ))}
        </div>
        <div className="panel grid gap-3">
          <h3 className="h5">{t("Next seven days · Madrid", "Próximos siete días · Madrid")}</h3>
          {data.calendar.map((day) => {
            const saved = docs.find((d) => d.kind === "social" && d.scheduled === day.day);
            return (
              <div className="grid gap-1 border-t border-line py-2" key={day.day}>
                <span className="text-sm">
                  {day.day} · {day.city} · {day.region}
                </span>
                <strong>
                  {saved?.title || t(day.en, day.es)} ·{" "}
                  {(saved?.design || day.design) === "reel" ? "Reel" : t("Carousel", "Carrusel")}
                </strong>
                {day.weekday === 1 && (
                  <p>{t("Academy research and follow-ups", "Investigación y seguimiento")}</p>
                )}
                {[3, 5].includes(day.weekday) && (
                  <p>
                    {day.weekday === 5
                      ? t("SEO article and weekly report", "Artículo SEO e informe semanal")
                      : t("SEO article", "Artículo SEO")}
                  </p>
                )}
                {day.weekday === 4 && <p>{t("Follow-up drafts", "Borradores de seguimiento")}</p>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="panel grid gap-3">
        <h3 className="h5">{t("Referrals and gross revenue", "Referidos e ingresos brutos")}</h3>
        <p>
          {t(
            "Monthly list value for verified paid plans",
            "Valor mensual de los planes de pago verificados",
          )}{" "}
          · {money(sales.gross)} ·{" "}
          {t("10% reinvestment scenario", "Escenario de reinversión del 10 %")} ·{" "}
          {money(sales.allowance)}
        </p>
        <p className="text-sm">
          {t(
            "30 days with consent. Referral commissions are estimates. Codes track visits only. No payouts or discounts are applied.",
            "30 días con consentimiento. Las comisiones son estimaciones. Los códigos atribuyen visitas. No se aplican pagos ni descuentos.",
          )}
        </p>
        {sales.referrals
          .filter((r) => r.visits || r.buyers)
          .map((r) => (
            <p key={r.code}>
              {r.name} · {r.visits} {t("visits", "visitas")} · {r.buyers} {t("paid", "pagos")} ·{" "}
              {money(r.estimate)}
            </p>
          ))}
      </div>
    </>
  );
}

export function Growth({ data, run, t }) {
  const { growth, ready } = data;
  return (
    <div className="panel grid gap-4">
      <h2 className="h4">{t("Instagram growth", "Crecimiento en Instagram")}</h2>
      <p>
        {t("Followers", "Seguidores")} · {growth.followers ?? "—"} · {t("Change", "Cambio")} ·{" "}
        {growth.change ?? "—"}
      </p>
      {!ready.instagram && (
        <p>
          {t(
            "Connect a professional account to publish approved media and import insights. Downloads work offline.",
            "Conecta una cuenta profesional para publicar contenidos aprobados e importar estadísticas. Puedes descargar las piezas sin conexión a Instagram.",
          )}
        </p>
      )}
      <div>
        <button
          className={outline}
          disabled={!ready.running || !ready.instagram}
          onClick={() => run({ action: "sync" })}
        >
          {t("Refresh insights and comments", "Actualizar métricas y comentarios")}
        </button>
      </div>
      {growth.best && (
        <strong>
          {t("Reference for future drafts", "Referencia para próximos borradores")} ·{" "}
          {growth.best.title}
        </strong>
      )}
      {growth.ranked.map((row) => (
        <div className="grid gap-1 border-t border-line py-3" key={row._id}>
          <b>{row.title}</b>
          <span>
            {t("Views", "Vistas")} {row.views ?? "—"} · {t("Reach", "Alcance")} {row.reach ?? "—"} ·{" "}
            {t("Saves", "Guardados")} {row.saved ?? "—"} · {t("Shares", "Compartidos")}{" "}
            {row.shares ?? "—"}
          </span>
          <span>
            {t("Visits", "Visitas")} {row.hits} · {t("Registrations", "Altas")} {row.signups} ·{" "}
            {t("Paid", "Pagos")} {row.buyers}
          </span>
        </div>
      ))}
      <h3 className="h5">{t("Accounts to review", "Cuentas para revisar")}</h3>
      {data.leads
        .filter((l) => l.instagram && l.stage !== "blocked")
        .map((l) => (
          <a key={l._id} className="text-link" target="_blank" rel="noreferrer" href={l.instagram}>
            {l.name} · {l.city}
          </a>
        ))}
      <h3 className="h5">{t("Comments", "Comentarios")}</h3>
      {data.comments.map((c) => (
        <div key={c._id}>
          <strong>{c.title}</strong>
          <p>{c.question}</p>
          <button
            className={outline}
            disabled={!ready.running || !ready.ai}
            onClick={() => run({ action: "reply", id: c._id, version: c.v })}
          >
            {t("Draft reply for inbox", "Preparar respuesta en la bandeja")}
          </button>
        </div>
      ))}
    </div>
  );
}

export function Inbox({ data, run, t }) {
  return (
    <div className="panel grid gap-4">
      <h2 className="h4">
        {t("Partner emails and comment replies", "Correos a entidades y respuestas")}
      </h2>
      <p>
        {t(
          "Start in Partnerships after recording permission. Replies to comments are posted manually.",
          "Empieza en Colaboraciones tras registrar el permiso. Las respuestas a comentarios se publican manualmente.",
        )}
      </p>
      {data.outbox
        .filter((d) => d.state !== "archived")
        .map((d) => {
          const lead = data.leads.find((l) => l._id === d.ref);
          const action = (step) => ({ action: "outreach", step, id: d._id, version: d.v });
          return (
            <form
              className="grid gap-3 border-t border-line py-4"
              key={d._id + d.v}
              onSubmit={(e) => {
                e.preventDefault();
                run({ ...action("approve"), ...Object.fromEntries(new FormData(e.currentTarget)) });
              }}
            >
              <strong>
                {lead?.name || "Instagram"} · {d.state}
              </strong>
              <p>{d.summary}</p>
              <label className="field">
                {t("Subject", "Asunto")}
                <input
                  name="title"
                  required
                  defaultValue={d.title}
                  readOnly={d.state !== "draft"}
                />
              </label>
              <label className="field">
                {t("Message", "Mensaje")}
                <textarea
                  rows={6}
                  name="body"
                  required
                  defaultValue={d.body}
                  readOnly={d.state !== "draft"}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {d.state === "draft" && (
                  <button className={primary}>{t("Approve", "Aprobar")}</button>
                )}
                {d.state === "approved" && !d.reply && (
                  <>
                    <button
                      type="button"
                      className={outline}
                      disabled={!data.ready.running}
                      onClick={() => run(action("open"))}
                    >
                      {t("Open in mail app", "Abrir en correo")}
                    </button>
                    <button
                      type="button"
                      className={primary}
                      disabled={!data.ready.mail}
                      onClick={() => run(action("send"))}
                    >
                      {t("Send to", "Enviar a")} {lead?.email}
                    </button>
                  </>
                )}
                {["draft", "approved", "uncertain"].includes(d.state) && (
                  <button type="button" className={outline} onClick={() => run(action("archive"))}>
                    {t("Archive", "Archivar")}
                  </button>
                )}
              </div>
            </form>
          );
        })}
    </div>
  );
}
