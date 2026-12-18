import { notFound } from "next/navigation";
import { siteFields } from "@/lib/admin/site";
import { session } from "@/lib/auth";
import { permitted } from "@/lib/billing/access";
import { Section, Head, Action } from "@/components/ui/Shared";
import Vocabulary from "@/components/learning/Vocabulary";
export async function generateMetadata() {
  const { studio: c } = await siteFields();
  if (!c) notFound();
  return { title: c.vocabulary, description: c.intro, alternates: { canonical: "/vocabulario" } };
}
export default async function Page() {
  const [{ studio: c, vocabulary, pricing }, { user }] = await Promise.all([
    siteFields(),
    session(),
  ]);
  if (!c || !vocabulary) notFound();
  const decks = vocabulary.filter((deck) => permitted(deck, user));
  return (
    <Section spacing="small" layout="grid gap-6">
      <Head
        title={c.vocabulary}
        label={c.cards}
        aside={
          <Action href="/practicar" variant="outline" size="small">
            {c.start}
          </Action>
        }
      >
        {c.intro}
      </Head>
      <Vocabulary decks={decks} copy={c} initial={user?.words || {}} signed={!!user} />
      {decks.length < vocabulary.length && (
        <div className="panel flex flex-wrap items-center justify-between gap-3">
          <strong>
            {c.deck} · {decks.length} / {vocabulary.length}
          </strong>
          <Action href="/precios" size="small">
            {pricing.plusTitle}
          </Action>
        </div>
      )}
    </Section>
  );
}
