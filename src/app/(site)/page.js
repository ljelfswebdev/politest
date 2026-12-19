import { brand } from "@/lib/brand";
import StructuredData from "@/components/StructuredData";
import Link from "@/components/SiteLink";
import HomeBanner from "@/components/HomeBanner";
import { Section, Action, Label, IconTile } from "@/components/ui/Shared";
import Icon from "@/components/ui/Icon";
import { Comparison, Faq, Plans, FinalCTA } from "@/components/Marketing";
import HomeExample from "@/components/HomeExample";
import { formats } from "@/lib/learning/exercises";
import { publicCatalogue, session, studyHistory } from "@/lib/auth";

import WeeklyPlan from "@/components/account/WeeklyPlan";
import { Daily } from "@/components/account/StudyActions";
import { dailyPlan } from "@/lib/learning/study";
import { requestTime } from "@/lib/clock";
import { permitted } from "@/lib/billing/access";
import { nextTask } from "@/lib/learning/plan";
export async function generateMetadata() {
  const { general, guest } = (await publicCatalogue()).settings;
  return {
    title: { absolute: general.title },
    description: general.description,
    alternates: { canonical: "/" },
    openGraph: {
      title: general.title,
      description: general.description,
      images: [guest.cover?.url || "/guardia-civil.webp"],
    },
  };
}
export default async function Home() {
  const [{ user }, data, history] = await Promise.all([
    session(),
    publicCatalogue(),
    studyHistory(),
  ]);
  const { profiles, settings } = data;
  const next = nextTask(history, data.lessons, user, data.settings);
  const nextPaper =
    user &&
    settings.studio &&
    data.papers.find(
      (p) => permitted(p, user) && !history.some((a) => a.mode === "paper" && a.source === p.id),
    );
  const h = settings.homepage;
  const demos = settings.demos.slice(0, 3);
  const sample = demos[2];
  const arrange = settings.demos.find((q) => q.type === "arrange");
  return (
    <>
      <StructuredData
        type="WebSite"
        path="/"
        name={brand}
        description={settings.general.description}
      />
      <HomeBanner
        banner={user ? settings.member : settings.guest}
        member={!!user}
        person={user?.name?.split(" ")[0]}
        next={next}
        resume={!user && history.some((a) => !a.submitted)}
      />
      {!user && arrange && settings.studio?.demoNow && (
        <div className="border-b border-line bg-surface">
          <div className="container">
            <details className="mx-auto max-w-2xl">
              <summary className="cursor-pointer py-4 text-center font-bold text-secondary">
                {settings.studio.demoNow} · {formats.arrange}
              </summary>
              <div className="pb-5">
                <HomeExample
                  type="arrange"
                  demos={[arrange]}
                  instructions={{ arrange: settings.instructions.arrange }}
                >
                  <p>{arrange.prompt}</p>
                </HomeExample>
              </div>
            </details>
          </div>
        </div>
      )}
      {user && settings.studio && (
        <Section spacing="small" layout="grid gap-4">
          <Daily
            copy={settings.studio}
            plan={dailyPlan(history, data.lessons, user, requestTime())}
            initial={user.studyMinutes || 15}
            beginner={!history.some((a) => a.submitted)}
          />
          <WeeklyPlan data={data} user={user} history={history} />
          {nextPaper && !settings.studio.weeklyChallenge && (
            <Link className="text-link justify-self-start" href={"/simulacros/" + nextPaper.slug}>
              {settings.studio.nextPaper} · {nextPaper.title}
            </Link>
          )}
        </Section>
      )}
      {h.showFeatures && (
        <Section
          background="white"
          spacing="small"
          label={h.resources}
          layout="grid gap-y-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-line"
        >
          {h.features.map(({ icon, title, copy, link: href }) => (
            <Link
              href={href}
              key={icon}
              className="motion-card group flex items-center gap-3.5 sm:pr-3 lg:justify-center lg:px-3 lg:first:justify-start lg:first:pl-0 lg:last:justify-end lg:last:pr-0 xl:gap-4"
            >
              <IconTile large name={icon} />
              <div className="grid gap-1">
                <h2 className="h5 transition-colors group-hover:text-secondary">{title}</h2>
                <p className="text-[.88rem] leading-snug text-muted">{copy}</p>
              </div>
            </Link>
          ))}
        </Section>
      )}
      {h.showExams && (
        <Section layout="grid gap-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="grid gap-3">
              <Label>{h.examLabel}</Label>
              <h2>{h.examTitle}</h2>
            </div>
            <Link
              href={h.compareLink}
              className="flex min-h-11 items-center gap-2 font-bold text-secondary hover:underline"
            >
              {h.compare} <Icon name="arrow" />
            </Link>
          </div>
          <Comparison profiles={profiles} />
          <p className="text-center text-muted">
            {h.help}{" "}
            <Link href={h.helpLink} className="text-link">
              {h.helpButton}
            </Link>
          </p>
        </Section>
      )}
      {h.showSteps && (
        <Section background="white" layout="grid items-center gap-10 md:grid-cols-2 lg:gap-24">
          <div className="grid gap-5">
            <Label>{h.stepsLabel}</Label>
            <h2>{h.stepsTitle}</h2>
            {h.steps.map(({ title: t, copy: c }, i) => (
              <div key={t} className="motion-card mt-2 flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint font-bold text-secondary">
                  {i + 1}
                </span>
                <div>
                  <h3 className="h5">{t}</h3>
                  <p className="mt-1 text-muted">{c}</p>
                </div>
              </div>
            ))}
          </div>
          <HomeExample
            demos={demos}
            instructions={Object.fromEntries(
              demos.map(({ type }) => [type, settings.instructions[type]]),
            )}
          >
            <div className="panel grid min-h-[28rem] content-center gap-5">
              <Label>{formats[sample.type]}</Label>
              <p className="h5">{sample.prompt}</p>
              <p>{settings.instructions[sample.type]}</p>
              <div className="flex flex-wrap gap-2" lang="en">
                {sample.options?.map((o) => (
                  <span key={o.id} className="rounded-lg border border-line p-3 font-semibold">
                    {o.text}
                  </span>
                ))}
                {sample.tiles?.map((word, i) => (
                  <span className="rounded-lg border border-line p-3 font-semibold" key={i}>
                    {word}
                  </span>
                ))}
              </div>
              <Action href="/practicar">{settings.listings.practice.title}</Action>
            </div>
          </HomeExample>
        </Section>
      )}
      {h.showPlans && (
        <Section layout="grid gap-9">
          <div className="grid justify-items-center gap-3 text-center">
            <Label>{h.plansLabel}</Label>
            <h2>{h.plansTitle}</h2>
          </div>
          <Plans data={data} user={user} compact />
        </Section>
      )}
      {h.showFaq && (
        <Section background="white">
          <Faq faq={settings.faq} copy={h} />
        </Section>
      )}
      {h.showEnd && <FinalCTA copy={h} />}
    </>
  );
}
