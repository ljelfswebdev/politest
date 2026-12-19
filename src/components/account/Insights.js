import WeeklyPlan from "./WeeklyPlan";
import { stageResult } from "@/lib/learning/progress";
import { report, dailyPlan } from "@/lib/learning/study";
import { permitted } from "@/lib/billing/access";
import { requestTime } from "@/lib/clock";
import { score } from "@/lib/learning/constants";
import Link from "@/components/SiteLink";
import { Print, Daily, PersonalNote } from "./StudyActions";
import Offline from "./Offline";
import { Begin } from "../learning/Controls";
export default function Insights({ data, user, history, section }) {
  const c = data.settings.studio;
  if (!c) return null;
  const now = requestTime();
  if (section === "guardados") {
    const notes = (user.studyNotes || []).filter((note) => permitted(note, user));
    return (
      <div className="panel grid gap-4">
        <h2 className="h4">
          {c.saved} · {notes.length}
        </h2>
        {notes.length > 0 && (
          <div className="justify-self-start">
            <Begin small data={{ mode: "saved", count: 10 }}>
              {c.start}
            </Begin>
          </div>
        )}
        {notes.map((n) => (
          <div key={n.question} className="grid gap-2 border-t border-line pt-4">
            <Link
              className="text-link wrap-anywhere"
              href={"/resultados/" + n.attempt + "#q-" + n.question}
            >
              {history.find((a) => a._id === n.attempt)?.title} · {n.question}
            </Link>
            <p className="whitespace-pre-line wrap-anywhere">{n.text}</p>
            <PersonalNote copy={c} attempt={n.attempt} initial={n} question={n.question} />
          </div>
        ))}
      </div>
    );
  }
  const plan = dailyPlan(history, data.lessons, user, now);
  if (!section)
    return (
      <>
        <Daily
          copy={c}
          plan={plan}
          initial={user.studyMinutes || 15}
          beginner={!history.some((a) => a.submitted)}
        />
        <WeeklyPlan data={data} user={user} history={history} />
        <Offline
          copy={c}
          choices={Object.fromEntries(
            data.lessons
              .filter((t) => t.level === "Examen" && t.access === "free")
              .map((t) => [t.id, t.title.es]),
          )}
        />
      </>
    );
  const { current, previous, mocks } = report(history, now, user.zone);
  return (
    <div className="study-report grid gap-5">
      <div className="panel grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="h4">{c.weekly}</h2>
          <Print label={c.print} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Object.keys(current).map((k) => (
            <div key={k} className="rounded-xl bg-tint p-4">
              <strong className="text-sm">{c[k]}</strong>
              <p className="h3">{current[k]}</p>
              <p className="text-sm text-muted">
                {c.previous} · {previous[k]}
              </p>
            </div>
          ))}
        </div>
        <h3 className="h5">{c.milestones}</h3>
        <div className="flex flex-wrap gap-3">
          {[
            [
              c.completedUnit,
              data.lessons.some((t) =>
                ["easy", "medium", "hard", "selfTest"].every(
                  (stage) => stageResult(history, t.id, stage).done,
                ),
              ),
            ],
            [c.weekGoal, current.days >= user.goal],
            [
              c.best +
                " · " +
                (mocks.length
                  ? score({ net: Math.max(...mocks.map((x) => x.net)), total: 20 })
                  : "—"),
              mocks.length > 0,
            ],
            ["8/20", mocks.some((m) => m.net >= 8)],
            ["18/20", mocks.some((m) => m.net >= 18)],
          ].map(([s, on]) => (
            <span
              className={
                "rounded-full px-4 py-2 text-sm font-bold " +
                (on ? "bg-secondary text-white" : "bg-tint text-muted")
              }
              key={s}
            >
              {on ? "✓ " : ""}
              {s}
            </span>
          ))}
        </div>
      </div>
      <div className="panel grid gap-4">
        <h2 className="h4">{c.progress}</h2>
        <p className="body-small text-muted">{c.first}</p>
        {!mocks.length && (
          <Link className="text-link" href="/simulacros">
            {c.firstTest}
          </Link>
        )}
        {mocks.length > 0 && c.compareMocks && <h3 className="h5">{c.compareMocks}</h3>}
        {[...Map.groupBy(mocks, (m) => m.minutes)].map(([minutes, group]) => (
          <div key={minutes} className="grid gap-3">
            <strong>
              {minutes ? minutes + " min" : "Sin cronómetro"} · {group.length}
            </strong>
            {group.slice(-12).map((m) => (
              <Link
                key={m.id}
                href={"/resultados/" + m.id}
                className="grid grid-cols-[1fr_64px] items-center gap-2 text-sm sm:grid-cols-[215px_1fr_70px]"
              >
                <span className="col-span-full sm:col-auto">
                  {m.date} · {m.title}
                </span>
                <span className="relative block h-3 rounded-full bg-tint">
                  <span className="absolute left-[40%] h-full w-px bg-primary" />
                  <span
                    className="block h-full rounded-full bg-secondary"
                    style={{ width: m.net * 5 + "%" }}
                  />
                </span>
                <strong className="text-right">{score({ net: m.net, total: 20 })}</strong>
              </Link>
            ))}
          </div>
        ))}
        {plan.levels.length > 0 && (
          <>
            <h3 className="h5 mt-2">{c.review}</h3>
            {plan.levels.map((t) => (
              <Link
                className="flex justify-between gap-3 border-t border-line py-2 font-bold hover:underline"
                key={t.id}
                href={"/gramatica/" + t.slug}
              >
                {t.title}
                <span>
                  {t.hits}/{t.count}
                </span>
              </Link>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
