import { notFound } from "next/navigation";
import { Section, Head, Back, Action, Tag } from "@/components/ui/Shared";
import { PaperStart } from "@/components/learning/Controls";
import { Locked } from "@/components/learning/Catalogue";
import { permitted } from "@/lib/billing/access";
import { revision } from "@/lib/admin/catalogue";
import { routeName, score } from "@/lib/learning/constants";
import { session, studyHistory, publicCatalogue } from "@/lib/auth";
export async function generateMetadata({ params }) {
  const { slug } = await params;
  return {
    title: (await publicCatalogue()).papers.find((p) => p.slug === slug)?.title || "Simulacro",
    alternates: { canonical: "/simulacros/" + slug },
  };
}
export default async function Page({ params, searchParams }) {
  const [{ papers, profiles, settings }, { slug }, { volver }, history, { user }] =
    await Promise.all([publicCatalogue(), params, searchParams, studyHistory(), session()]);
  const p = papers.find((p) => p.slug === slug);
  if (!p) notFound();
  const exam = settings.exam?.player;
  const current = history.filter((a) => a.source === p.id);
  const pending = current.find((a) => !a.submitted),
    rows = current.filter((a) => a.submitted);
  const allowed = permitted(p, user);
  const pack = allowed ? await revision(p.hash) : null;
  return (
    <Section>
      <Back href={"/simulacros" + (volver ? "?" + new URLSearchParams(volver) : "")}>
        Simulacros
      </Back>
      <Head title={p.title} label={routeName(p.routes[0], profiles)}>
        {p.description}
      </Head>
      {pending && <Action href={"/intentos/" + pending._id}>Continuar intento guardado</Action>}
      {!pack ? (
        <Locked title={p.title} pricing={settings.pricing} />
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[1.3fr_1fr]">
          <div className="panel grid gap-5">
            <Tag>{exam ? exam.format : p.count + " preguntas"}</Tag>
            <h2 className="h4">Estructura</h2>
            {exam ? (
              <>
                <p>{exam.formula}</p>
                <p>{exam.threshold}</p>
                <p>{exam.reserveNotice}</p>
              </>
            ) : (
              [...new Set(pack.questions.map((q) => q.group))].map((g) => (
                <p className="flex justify-between gap-3 border-b border-line pb-3" key={g}>
                  {g}
                  <strong>{pack.questions.filter((q) => q.group === g).length}</strong>
                </p>
              ))
            )}
            <p className="text-muted">
              {exam
                ? settings.requirements.notice
                : settings.guide.rules[0] + " " + settings.guide.notice}
            </p>
          </div>
          <div className="panel grid gap-5">
            <h2 className="h4">Antes de empezar</h2>
            {rows.length > 0 && (
              <p>
                Intentos · {rows.length}
                <br />
                Último · {score(rows[0].score)}
                <br />
                Mejor ·{" "}
                {score(
                  [...rows].sort(
                    (a, b) => (b.score.net ?? b.score.correct) - (a.score.net ?? a.score.correct),
                  )[0].score,
                )}
              </p>
            )}
            <PaperStart slug={slug} minutes={p.minutes} exam={exam} />
          </div>
        </div>
      )}
    </Section>
  );
}
