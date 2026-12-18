import Mix from "@/components/learning/Mix";
import Link from "@/components/SiteLink";
import { Section, Head, Action } from "@/components/ui/Shared";
import { session, studyHistory, publicCatalogue } from "@/lib/auth";
import { hasPlus, permitted } from "@/lib/billing/access";
import { resumeAttempt } from "@/lib/learning/plan";
import { formats } from "@/lib/learning/exercises";
import { TopicPicker } from "@/components/learning/Practice";
export async function generateMetadata() {
  const copy = (await publicCatalogue()).settings.listings.practice;
  return { title: copy.title, description: copy.intro, alternates: { canonical: "/practicar" } };
}
export default async function Page({ searchParams }) {
  const [
    { user },
    history,
    {
      lessons,
      settings: {
        studio,
        listings: { practice: copy },
      },
    },
    { tipo, q, plan },
  ] = await Promise.all([session(), studyHistory(), publicCatalogue(), searchParams]);
  const draft = resumeAttempt(
    history.filter((a) => a.mode !== "paper"),
    user,
  );
  const chosen = Object.hasOwn(formats, tipo) ? tipo : "";
  const byTopic = Map.groupBy(
    history.filter((a) => a.mode === "focus" && a.submitted),
    (a) => a.topic,
  );
  const topics = lessons
    .filter((t) => !chosen || t.formats?.includes(chosen))
    .map((t) => {
      const rows = byTopic.get(t.id) || [];
      return {
        id: t.id,
        title: t.title,
        slug: t.slug,
        locked: !permitted(t, user),
        level: t.level,
        access: t.access,
        done: new Set(rows.map((a) => a.format)).size,
        formats: t.formats?.filter((k) => Object.hasOwn(formats, k)).length,
      };
    })
    .sort(
      (a, b) =>
        Number(b.level === "Examen") - Number(a.level === "Examen") ||
        Number(a.locked) - Number(b.locked),
    );
  return (
    <Section spacing="small" layout="practice-in grid grid-cols-1 gap-6">
      <Head
        label={copy.label}
        title={copy.title}
        aside={
          <Link className="text-link py-2" href="/como-practicar">
            Cómo practicar
          </Link>
        }
      >
        {chosen ? "Elige un tema para practicar «" + formats[chosen] + "»." : copy.intro}
      </Head>
      {draft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel bg-navy px-5 py-4 text-white">
          <div>
            <p className="text-xs font-bold tracking-wider text-tertiary uppercase">
              Sesión pendiente
            </p>
            <h2 className="h5 mt-1">{draft.title}</h2>
          </div>
          <Action href={"/intentos/" + draft._id} size="small" variant="gold">
            Continuar
          </Action>
        </div>
      )}
      {studio && (
        <Mix
          copy={studio}
          topics={topics.filter((t) => !t.locked && t.level === "Examen")}
          signed={!!user}
        />
      )}
      <TopicPicker
        topics={topics}
        initial={chosen}
        plus={hasPlus(user)}
        initialQuery={typeof q === "string" ? q : ""}
        initialOnly={plan === "1"}
      />
    </Section>
  );
}
