import { publicCatalogue, studyHistory } from "@/lib/auth";
import { revision } from "@/lib/admin/catalogue";
import { permitted } from "@/lib/billing/access";
import { rankedErrors, retryPool } from "@/lib/learning/coaching";
import { reviewProgress } from "@/lib/learning/progress";
import { fmt } from "@/lib/learning/constants";
import { answered } from "@/lib/learning/exercises";
import Link from "../SiteLink";
import { Action } from "../ui/Shared";
import { Begin } from "./Controls";

export default async function NextPractice({ attempt: a, user, copy: c }) {
  const [{ lessons, settings }, history] = await Promise.all([publicCatalogue(), studyHistory()]);
  const rows = a.results.map((r) => ({
    ...r,
    blank:
      r.blank ??
      !answered(
        a.questions.find((q) => q.id === r.id),
        a.answers[r.id],
      ),
  }));
  const ranked = rankedErrors(rows, lessons, user);
  const top = ranked[0];
  const available = lessons.filter((l) => permitted(l, user));
  const blank = rows.find((r) => r.blank && available.some((l) => l.id === r.topic));
  const guided =
    available.find((l) => l.id === blank?.topic) || available.find((l) => l.level === "Examen");
  const { queue, retained } = reviewProgress(
    history.filter((h) => h.submitted && h.submitted <= a.submitted && permitted(h, user)),
  );
  const keys = new Set(rows.map((r) => r.key));
  const next = queue.find((r) => keys.has(r.key) && r.interval > 0);
  const recalled = [...retained.values()].filter((r) => r.attempt === a._id).length;
  const lesson = top?.lesson;
  const pack = lesson && (await revision(lesson.hash));
  const objective = top?.item.objective;
  const clue = top && a.questions.find((q) => q.id === top.item.id)?.feedback?.es;
  const pool = pack ? retryPool(pack, objective) : [];
  const seen = new Set(history.flatMap((h) => h.issued || []));
  const request = lesson && {
    mode: "retry",
    attempt: a._id,
    topic: lesson.id,
    revision: lesson.hash,
    objective,
    count: 5,
  };
  const fallback = settings.reinforcement?.find((r) =>
    rows.some((q) => !q.correct && q.topic === r.id),
  );
  const title = lesson?.title.es || fallback?.title;
  const perfect = a.score.correct === a.score.total;
  return (
    <div className="grid gap-3 border-t border-white/20 pt-5">
      {!!recalled && (
        <strong className="text-tertiary">
          {c.retained} · {recalled}
        </strong>
      )}
      {next && (
        <p>
          {c.nextReview} · {fmt(next.due, user?.zone)}
        </p>
      )}
      {top ? (
        <>
          <h2 className="h4">
            {c.review} · {title}
          </h2>
          <p className="body-small text-cloud">
            {c.missEvidence} · {top.misses}/{top.total}
          </p>
          {clue && <p>{clue}</p>}
          {pool.length >= 5 && (
            <>
              <p>{c.retryHelp}</p>
              {pool.filter((q) => !seen.has(q.id)).length < 5 && (
                <p className="body-small">{c.repeatNotice}</p>
              )}
              <div className="flex flex-wrap gap-3">
                <Begin data={request} gold>
                  {c.retryFive}
                </Begin>
                {pack.patterns?.some((p) => p.objective === objective) && (
                  <Begin data={{ ...request, format: "arrange" }}>{c.tryTiles}</Begin>
                )}
              </div>
            </>
          )}
          <Link
            className="w-fit py-2 font-bold underline underline-offset-4"
            href={"/gramatica/" + lesson.slug + "#" + top.item.block}
          >
            {c.reviewRule} · {title}
          </Link>
          {ranked.length > 1 && (
            <details>
              <summary className="cursor-pointer py-2 font-bold">
                {c.errors} · {c.topic}
              </summary>
              {ranked.slice(1).map(({ lesson: l, item, misses, total }) => (
                <Link
                  className="block py-3 underline"
                  key={l.id}
                  href={"/gramatica/" + l.slug + "#" + item.block}
                >
                  {l.title.es} · {misses}/{total}
                </Link>
              ))}
            </details>
          )}
        </>
      ) : perfect ? (
        <div className="justify-self-start">
          <Begin data={{ mode: "quick" }} gold>
            {c.freshStart}
          </Begin>
        </div>
      ) : blank && guided ? (
        <div className="justify-self-start">
          <Begin data={{ mode: "lesson", topic: guided.id, stage: "easy" }} gold>
            {c.guidedStart} · {guided.title.es}
          </Begin>
        </div>
      ) : fallback ? (
        <Action href={fallback.link} variant="gold">
          {c.revisit} · {fallback.title}
        </Action>
      ) : (
        <Action href="/practicar" variant="gold">
          {c.guidedStart}
        </Action>
      )}
    </div>
  );
}
