import NextPractice from "@/components/learning/NextPractice";
import { PersonalNote } from "@/components/account/StudyActions";
import { redirect, notFound } from "next/navigation";
import Link from "@/components/SiteLink";
import { siteFields } from "@/lib/admin/site";
import { scoredQuestions, scoreLabel } from "@/lib/learning/exam";
import { session } from "@/lib/auth";
import { owned } from "@/lib/learning/attempts";
import { correction, marks } from "@/lib/learning/assessment";
import { permitted } from "@/lib/billing/access";
import { score, stages } from "@/lib/learning/constants";
import { Section, Tag, Action, Head } from "@/components/ui/Shared";
import { Begin } from "@/components/learning/Controls";
import Checklist from "@/components/learning/Checklist";
import { answered, promptLang } from "@/lib/learning/exercises";
import Feedback from "@/components/learning/Feedback";
import { Report } from "@/components/learning/Player";
export const metadata = { title: "Resultados", robots: { index: false, follow: false } };
export default async function Page({ params, searchParams }) {
  const [{ id }, { owner, user }] = await Promise.all([params, session()]);
  let a;
  try {
    a = await owned(id, owner, user);
  } catch (e) {
    if (e.status === 404) notFound();
    if (e.status === 403) redirect("/precios");
    throw e;
  }
  if (!a.submitted) redirect("/intentos/" + id);
  const access = permitted(a, user);
  const s = a.score;
  const counted = a.exam ? scoredQuestions(a.questions, a.exam.annulled) : a.questions;
  const { studio, exam, reinforcement = [] } = await siteFields();
  const copy = (a.exam || a.cumulative) && exam?.player;
  const origin = a.questions.find((q) => q.topicId === a.topic) || a.questions[0];
  const focus = a.mode === "focus" && a.topic && a.format;
  const nextLevel = focus && { easy: "medium", medium: "hard" }[a.stage];
  const second =
    a.mode === "lesson" && a.part === 0 && a.score.total === 5 && a.stage !== "selfTest";
  const review = (await searchParams).ver;
  const filters = [
    ["todas", "Todas", () => true],
    [
      "fallos",
      "Errores",
      (q) =>
        counted.includes(q) &&
        !q.checklist &&
        answered(q, a.answers[q.id]) &&
        !a.results.find((r) => r.id === q.id)?.correct,
    ],
    [
      "blanco",
      "En blanco",
      (q) => counted.includes(q) && !q.checklist && !answered(q, a.answers[q.id]),
    ],
    ["marcadas", "Marcadas", (q) => a.flags[q.id]],
  ];
  const filter = filters.find((f) => f[0] === review) || filters[0];
  const groups = [...new Set(counted.map((q) => q.group || q.slug))];
  const coached =
    access &&
    studio?.retryFive &&
    ["diagnostic", "paper", "mixed", "retry", "lesson", "focus", "quick"].includes(a.mode);
  const priorities = new Map();
  if (!coached && access && studio && ["paper", "diagnostic"].includes(a.mode)) {
    for (const q of counted) {
      if (priorities.size === 3) break;
      if (correction(q, a.answers[q.id]).correct) continue;
      const link = q.slug
        ? { link: "/gramatica/" + q.slug + "#" + q.block, title: q.group || q.slug }
        : reinforcement.find((r) => r.id === q.topicId);
      if (link) priorities.set(link.link, link);
    }
  }
  return (
    <Section layout="mx-auto grid max-w-[970px] gap-6">
      <Head label="Resultados" title={a.title} />
      <div className="motion-card grid gap-6 rounded-panel bg-navy p-6 text-white md:p-9">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-cloud">
              {a.exam ? copy.net : a.cumulative && copy ? copy.cumulative : "Preguntas objetivas"}
            </span>
            <p className="h2 mt-2">{score(s)}</p>
          </div>
          <div className="grid grid-cols-3 gap-4 text-center text-sm md:gap-8">
            {[
              [s.correct, "Aciertos"],
              [s.incorrect, "Errores"],
              [s.blank, "En blanco"],
            ].map(([n, t]) => (
              <div key={t}>
                <strong className="h3 mb-1 block">{n}</strong>
                {t}
              </div>
            ))}
          </div>
        </div>
        {a.exam && (
          <div className="grid gap-2 border-t border-white/20 pt-4">
            <strong className="h4 text-tertiary">{scoreLabel(s, copy)}</strong>
            <p>{copy.formula}</p>
            <p>
              {copy.net} · {s.correct} − {s.incorrect}/3 · {s.net >= 8 ? "+" : ""}
              {(s.net - 8).toLocaleString("es-ES", { maximumFractionDigits: 2 })} respecto al mínimo
            </p>
            <p>{copy.threshold}</p>
            <p>
              {a.exam.annulled ? copy.substitution.replace("{n}", a.exam.annulled) : copy.noReserve}
            </p>
          </div>
        )}
        <p className="body-small text-cloud">
          {Math.floor((a.submitted - a.started) / 60000)} min{" "}
          {Math.floor((a.submitted - a.started) / 1000) % 60} s ·{" "}
          {a.timed ? "Con cronómetro" : "Sin cronómetro"}
          {a.usedHints ? " · Con pistas" : ""}
          {a.repeat ? " · Con repeticiones" : ""}
          {s.review > 0 && " · " + s.review + " tareas de autoevaluación"}
        </p>
        {coached && <NextPractice attempt={a} user={user} copy={studio} />}
        {!user && (
          <div className="flex flex-wrap items-center justify-between gap-5 border-t border-white/20 pt-5">
            <p>Guarda el resultado y continúa en cualquier dispositivo.</p>
            <Action href={"/registro?next=/resultados/" + id} variant={coached ? "light" : "gold"}>
              Guardar mi progreso
            </Action>
          </div>
        )}
      </div>
      {access ? (
        <>
          {priorities.size > 0 && (
            <div className="panel grid gap-3">
              <h2 className="h4">{studio.review}</h2>
              {[...priorities.values()].map((row, i) => (
                <Link key={row.link} href={row.link} className="text-link">
                  {i + 1}. {row.title}
                </Link>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {a.exam && s.incorrect > 0 && (
              <Action href={"/resultados/" + id + "?ver=fallos#correccion"} variant="gold">
                Revisar errores
              </Action>
            )}
            {second && (
              <Begin data={{ mode: "lesson", topic: a.topic, stage: a.stage, previous: id }} gold>
                Continuar al segundo bloque
              </Begin>
            )}
            {focus && nextLevel && (
              <Action
                variant="gold"
                href={"/practicar/" + origin.slug + "?tipo=" + a.format + "&nivel=" + nextLevel}
              >
                Subir a {stages[nextLevel]}
              </Action>
            )}
            {focus ? (
              <Action
                href={"/practicar/" + origin.slug + "?tipo=" + a.format + "&nivel=" + a.stage}
                variant="outline"
              >
                Cambiar ejercicio o nivel
              </Action>
            ) : a.mode === "paper" ? (
              <Action href={"/simulacros/" + (a.slug || a.source)} variant="outline">
                Volver al simulacro
              </Action>
            ) : a.topic ? (
              <Action href={"/gramatica/" + origin.slug + "#practica"} variant="outline">
                Volver a los niveles
              </Action>
            ) : (
              <Action href="/practicar" variant="outline">
                Seguir practicando
              </Action>
            )}
            {user && (
              <Action href="/mi-cuenta/progreso" variant="outline">
                Ver progreso
              </Action>
            )}
          </div>
          <details open={!a.exam && groups.length <= 4} className="grid gap-4">
            <summary className="h4 cursor-pointer py-3">Resultados por área</summary>
            <div className="grid gap-4 md:grid-cols-2">
              {groups.map((g) => {
                const qs = counted.filter((q) => (q.group || q.slug) === g);
                const totals = marks(qs, a.answers);
                const first = qs.find((q) => !correction(q, a.answers[q.id]).correct) || qs[0];
                return (
                  <div className="panel grid gap-3 p-5" key={g}>
                    <h3 className="h5 capitalize">{g?.replaceAll("-", " ")}</h3>
                    <p>
                      {totals.total
                        ? "Has acertado " + totals.correct + " de " + totals.total + " preguntas."
                        : "Autoevaluación guiada"}
                    </p>
                    {first.slug && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          className="text-link"
                          href={"/gramatica/" + first.slug + "#" + first.block}
                        >
                          Repasar la regla
                        </Link>
                        <Begin
                          small
                          data={{ mode: "retry", topic: first.topicId, objective: first.objective }}
                        >
                          Practicar de nuevo
                        </Begin>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
          <h2 id="correccion" className="h3 scroll-mt-24">
            Corrección pregunta a pregunta
          </h2>
          <nav aria-label="Filtrar correcciones" className="flex flex-wrap gap-2">
            {filters.map(([key, label, include]) => (
              <Link
                key={key}
                href={"/resultados/" + id + "?ver=" + key + "#correccion"}
                aria-current={filter[0] === key ? "page" : undefined}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-bold hover:border-secondary aria-[current]:border-secondary aria-[current]:bg-brand aria-[current]:text-white"
              >
                {label} · {a.questions.filter(include).length}
              </Link>
            ))}
          </nav>
          {!a.questions.some(filter[2]) && <p className="panel">No hay preguntas en este grupo.</p>}
          {a.questions.map((q, i) => {
            if (!filter[2](q)) return null;
            const c = correction(q, a.answers[q.id], a.discarded?.[q.id]);
            return (
              <article className="panel grid gap-4 scroll-mt-28" id={"q-" + q.id} key={q.id}>
                <Tag tone={c.correct === null ? "grey" : c.correct ? "green" : "red"}>
                  {a.exam && i === a.questions.length - 1 ? copy.reserve : i + 1} ·{" "}
                  {!counted.includes(q) && copy.excluded + " · "}
                  {c.correct === null
                    ? "Autoevaluación"
                    : c.correct
                      ? "✓ Correcta"
                      : answered(q, a.answers[q.id])
                        ? "✕ Incorrecta"
                        : "En blanco"}
                </Tag>
                {studio && user && (
                  <PersonalNote
                    copy={studio}
                    initial={user.studyNotes?.find((n) => n.question === q.id)}
                    question={q.id}
                    attempt={id}
                  />
                )}
                {q.passage && (
                  <details>
                    <summary>Consultar texto</summary>
                    <p lang="en" className="whitespace-pre-line">
                      {q.passage}
                    </p>
                  </details>
                )}
                <h3 className="h5" lang={promptLang(q)}>
                  {q.prompt}
                </h3>
                <Feedback review c={c} copy={studio} hinted={!!a.assisted?.[q.id]} />
                {c.checklist && (
                  <Checklist
                    attempt={id}
                    id={q.id}
                    criteria={c.checklist}
                    initial={a.selfReview?.[q.id]}
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {q.slug && (
                    <Link href={"/gramatica/" + q.slug + "#" + q.block} className="text-link">
                      Ver explicación
                    </Link>
                  )}
                  <Report
                    attempt={id}
                    id={q.id}
                    translation={
                      q.type === "translation" && !!a.answers[q.id]?.trim() && !c.correct
                    }
                  />
                </div>
              </article>
            );
          })}
        </>
      ) : (
        <p className="panel">
          Tu puntuación se conserva. Para revisar las preguntas de Plus,{" "}
          <Link className="text-link" href="/mi-cuenta/suscripcion">
            consulta tu suscripción
          </Link>
          .
        </p>
      )}
    </Section>
  );
}
