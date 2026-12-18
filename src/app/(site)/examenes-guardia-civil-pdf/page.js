import StructuredData from "@/components/StructuredData";
import { siteUrl } from "@/lib/auth";
import { notFound } from "next/navigation";
import Link from "@/components/SiteLink";
import { Section, Label, Action } from "@/components/ui/Shared";
import Icon from "@/components/ui/Icon";
import { siteFields } from "@/lib/admin/site";
import { examPath } from "@/lib/learning/exam";
import ExamCalculator from "@/components/learning/ExamCalculator";

export async function generateMetadata() {
  const { exam: c } = await siteFields();
  if (!c) notFound();
  return {
    title: c.title,
    description: c.intro,
    alternates: { canonical: examPath },
    openGraph: { title: c.title, description: c.intro, url: examPath },
  };
}
export default async function Archive() {
  const { exam: c, requirements, studio } = await siteFields();
  if (!c) notFound();
  const { sessions, ...calculator } = c;
  const groups = Array.from(Map.groupBy(sessions, (s) => s.year)).sort(([a], [b]) =>
    b.localeCompare(a),
  );
  return (
    <>
      {studio && (
        <StructuredData
          type="CollectionPage"
          path={examPath}
          name={c.title}
          description={c.intro}
          details={{
            hasPart: groups.map(([year]) => ({
              "@type": "WebPage",
              name: studio.archiveTitle.replace("{year}", year),
              url: siteUrl() + examPath + "/" + year,
            })),
          }}
        />
      )}
      <Section background="navy" layout="grid justify-items-start gap-5">
        <Label light>{c.label}</Label>
        <h1 className="max-w-[23ch]">{c.title}</h1>
        <p className="body-large max-w-[64ch] text-cloud">{c.intro}</p>
        <nav className="flex flex-wrap gap-2" aria-label={c.nav}>
          {groups.map(([year]) => (
            <a
              key={year}
              className="btn btn-light-outline btn-small"
              href={"#convocatoria-" + year}
            >
              {year}
              <Icon name="down" size={16} />
            </a>
          ))}
        </nav>
      </Section>
      <Section layout="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.5fr)] lg:gap-12">
        <div className="grid min-w-0 gap-10">
          {groups.map(([year, rows]) => (
            <div key={year} className="grid scroll-mt-28 gap-4" id={"convocatoria-" + year}>
              <h2 className="h3">
                {studio ? (
                  <Link className="text-link" href={examPath + "/" + year}>
                    {studio.archiveTitle.replace("{year}", year)}
                  </Link>
                ) : (
                  year
                )}
              </h2>
              {rows.map((row) => (
                <article key={row.paperA} className="panel grid gap-4 p-5 sm:p-7">
                  <h3 className="h5">{row.title}</h3>
                  <p className="max-w-prose text-muted">{row.focus}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      [row.paperA, c.modelA],
                      [row.paperB, c.modelB],
                      [row.keyPdf, c.keyText],
                    ].map(([url, name]) =>
                      url ? (
                        <a
                          key={name}
                          className={
                            "btn btn-small " +
                            (url === row.keyPdf ? "btn-primary-outline" : "btn-primary")
                          }
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={year + " · " + row.title + " · " + name}
                        >
                          <Icon name="paper" size={17} />
                          {name}
                          <Icon name="up" size={15} />
                        </a>
                      ) : (
                        <span key={name} className="text-sm text-muted">
                          {c.missing}
                        </span>
                      ),
                    )}
                  </div>
                  <Link
                    href={row.reviewLink}
                    className="text-link inline-flex min-h-11 items-center gap-2 border-t border-line pt-3"
                  >
                    {row.reviewText}
                    <Icon name="arrow" size={17} />
                  </Link>
                </article>
              ))}
            </div>
          ))}
        </div>
        <aside className="grid gap-6 lg:sticky lg:top-24">
          <ExamCalculator copy={calculator} />
          <div className="grid gap-3">
            <h2 className="h4">{c.findings}</h2>
            <p className="text-muted">{c.method}</p>
            <a className="text-link" href={requirements.source}>
              {requirements.sourceLabel}
            </a>
            <Action variant="gold" href="/simulacros">
              {c.button}
            </Action>
          </div>
        </aside>
      </Section>
    </>
  );
}
