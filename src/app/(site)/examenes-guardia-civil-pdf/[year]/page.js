import { notFound } from "next/navigation";
import Link from "@/components/SiteLink";
import { Section, Label, Action } from "@/components/ui/Shared";
import { siteFields } from "@/lib/admin/site";
import { examPath } from "@/lib/learning/exam";
import ExamCalculator from "@/components/learning/ExamCalculator";
import AnswerSheet from "@/components/learning/AnswerSheet";

async function byYear(params) {
  const { year } = await params;
  const { exam, studio, answerKeys = [] } = await siteFields();
  const rows = exam?.sessions.filter((r) => r.year === year);
  if (!studio || !rows?.length) notFound();
  const title = studio.archiveTitle.replace("{year}", year);
  return { year, exam, studio, answerKeys, rows, title };
}
export async function generateMetadata({ params }) {
  const { year, title, rows } = await byYear(params);
  const url = examPath + "/" + year,
    description = rows[0].focus;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url },
  };
}
export default async function Sitting({ params }) {
  const { year, exam: c, studio: s, answerKeys, rows, title } = await byYear(params);
  return (
    <>
      <Section background="navy" layout="grid gap-5 justify-items-start">
        <Label light>{c.label}</Label>
        <h1 className="max-w-[25ch]">{title}</h1>
        <p className="max-w-prose text-cloud">{c.intro}</p>
        <Action href={examPath} variant="light">
          {c.nav}
        </Action>
      </Section>
      <Section layout="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.55fr)]">
        <div className="grid min-w-0 gap-6">
          {rows.map((row) => {
            const available = answerKeys.some((k) => k.keyPdf === row.keyPdf && k.year === year);
            return (
              <article className="panel grid gap-5" key={row.paperA}>
                <h2 className="h3">
                  {row.title} · {year}
                </h2>
                <p className="text-muted">{row.focus}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {["paperA", "paperB", "keyPdf"].map((field, i) =>
                    row[field] ? (
                      <a
                        key={field}
                        className={
                          "btn btn-small " + (i === 2 ? "btn-primary-outline" : "btn-primary")
                        }
                        href={row[field]}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {[c.modelA, c.modelB, c.keyText][i]}
                      </a>
                    ) : (
                      <span className="text-sm" key={field}>
                        {c.missing}
                      </span>
                    ),
                  )}
                </div>
                {available && <AnswerSheet keyPdf={row.keyPdf} labels={s} exam={c} />}
                <Link className="text-link" href={row.reviewLink}>
                  {row.reviewText}
                </Link>
              </article>
            );
          })}
        </div>
        <aside className="grid gap-5 lg:sticky lg:top-24">
          <ExamCalculator copy={c} />
          <p className="text-muted">{s.scoreNotice}</p>
          <Action href="/simulacros">{c.button}</Action>
        </aside>
      </Section>
    </>
  );
}
