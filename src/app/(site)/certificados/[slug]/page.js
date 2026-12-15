import { notFound, permanentRedirect } from "next/navigation";
import { Section, Head, Action, Back } from "@/components/ui/Shared";

import { publicCatalogue } from "@/lib/auth";
async function profile(params) {
  const { slug } = await params;
  if ((await publicCatalogue()).settings.exam) permanentRedirect("/requisitos");
  const p = (await publicCatalogue()).profiles.find((p) => p.id === slug);
  if (!p) notFound();
  return p;
}
export async function generateMetadata({ params }) {
  const p = await profile(params);
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: "/certificados/" + p.id },
  };
}
export default async function Page({ params }) {
  const c = (await publicCatalogue()).settings.requirements;
  const p = await profile(params);
  return (
    <Section>
      <Back href="/requisitos">{(await publicCatalogue()).settings.homepage.compare}</Back>
      <Head title={p.title} label={c.certificateLabel}>
        {p.description}
      </Head>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="panel grid gap-5">
          <h2 className="h4">{c.formatTitle}</h2>
          {p.parts.map(([part, time, tasks]) => (
            <div className="grid gap-1 border-t border-line pt-4" key={part}>
              <div className="flex flex-wrap justify-between gap-2 font-bold">
                {part}
                <span className="text-secondary">{time}</span>
              </div>
              <p className="text-muted">{tasks}</p>
            </div>
          ))}
          <a href={p.url} className="text-link">
            {c.formatLinkText}
          </a>
        </div>
        <div className="panel grid justify-items-start gap-5">
          <h2 className="h4">{c.year}</h2>
          <p>{p.condition}</p>
          <a className="text-link" href={c.source}>
            {c.shortSource}
          </a>
          <p className="text-muted">{c.notice}</p>
          <Action variant="gold" href={"/simulacros?ruta=" + p.id}>
            Ver simulacros
          </Action>
        </div>
      </div>
    </Section>
  );
}
