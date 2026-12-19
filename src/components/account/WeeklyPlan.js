import { revision } from "@/lib/admin/catalogue";
import { weeklyPlan, retryPool } from "@/lib/learning/coaching";
import { reviewProgress } from "@/lib/learning/progress";
import { scoredQuestions } from "@/lib/learning/exam";
import { fmt, score } from "@/lib/learning/constants";
import { permitted } from "@/lib/billing/access";
import { requestTime } from "@/lib/clock";
import { Action } from "../ui/Shared";
import { Begin } from "../learning/Controls";
import Link from "../SiteLink";
import { ReviewGoal } from "./StudyActions";

export default async function WeeklyPlan({ data, history, user }) {
  const c = data.settings.studio;
  if (!c?.weeklyChallenge || user.role !== "student") return null;
  const now = requestTime();
  const { since, reviews, completed, fresh, week, paper, pending, best, index } = weeklyPlan(
    history,
    data.papers,
    user,
    now,
  );
  const visible = history.filter((a) => permitted(a, user));
  const { retained, queue } = reviewProgress(visible);
  const next = queue.find(
    (r) =>
      r.interval && r.due > now && data.lessons.some((l) => l.id === r.topic && permitted(l, user)),
  );
  const mock = paper && (await revision(paper.hash));
  const focus =
    mock &&
    scoredQuestions(mock.questions, mock.annulled || 0)
      .map((q) => ({
        lesson: data.lessons.find((l) => l.access === "free" && l.slug === q.anchor?.split("#")[0]),
        objective: q.objective,
      }))
      .filter((row) => row.lesson && row.objective);
  const theme = focus?.[index % focus.length];
  const seen = new Set(history.flatMap((a) => a.issued || []));
  const recall =
    best &&
    theme &&
    best.results.some((r) => r.topic === theme.lesson.id && r.objective === theme.objective) &&
    retryPool(await revision(theme.lesson.hash), theme.objective).some((q) => !seen.has(q.id));
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      <div className="panel grid content-start gap-4">
        <h2 className="h4">
          {c.weekGoal} · {fmt(Date.parse(since), "UTC")}
        </h2>
        <p className="body-small text-muted">{c.weeklyHelp}</p>
        <ReviewGoal copy={c} initial={user.weeklyReviews || 2} completed={reviews} />
        {completed ? (
          <strong className="text-secondary">✓ {c.freshMock}</strong>
        ) : fresh ? (
          <Link href={"/simulacros/" + fresh.slug} className="text-link">
            {c.freshMock} · {fresh.title} →
          </Link>
        ) : (
          <p>{c.noFreshMock}</p>
        )}
        <div className="grid gap-1 border-t border-line pt-3 text-sm">
          <strong>
            {c.retained} · {retained.size}
          </strong>
          {next && (
            <p>
              {c.nextReview} · {fmt(next.due, user.zone)} ·{" "}
              {data.lessons.find((t) => t.id === next.topic).title.es}
            </p>
          )}
        </div>
      </div>
      {paper && (
        <div className="grid content-start justify-items-start gap-4 rounded-panel bg-navy p-6 text-white">
          <p className="text-sm font-bold text-tertiary">
            {c.weeklyChallenge} · {fmt(Date.parse(week), "UTC")}
          </p>
          <h2 className="h4">{paper.title}</h2>
          {theme && (
            <p>
              {c.challengeTopic} · {theme.lesson.title.es}
            </p>
          )}
          <p className="body-small text-cloud">{c.challengeHelp}</p>
          {best && (
            <Link className="font-bold underline" href={"/resultados/" + best._id}>
              {c.challengeBest} · {score(best.score)}
            </Link>
          )}
          {pending ? (
            <Action href={"/intentos/" + pending._id} variant="gold">
              {c.start} · {pending.title}
            </Action>
          ) : (
            <Begin
              gold
              data={{ mode: "paper", slug: paper.slug, timed: true, minutes: 20, challenge: week }}
            >
              {best ? c.tryAgain : c.joinChallenge}
            </Begin>
          )}
          {recall && (
            <Begin
              data={{
                mode: "retry",
                attempt: best._id,
                count: 1,
                topic: theme.lesson.id,
                objective: theme.objective,
                revision: theme.lesson.hash,
              }}
            >
              {c.oneMore}
            </Begin>
          )}
        </div>
      )}
    </div>
  );
}
