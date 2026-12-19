"use client";
import { useState } from "react";
import { request } from "@/lib/client";
import { useRouter } from "next/navigation";
import SelectField from "@/components/ui/SelectField";
import { Begin } from "../learning/Controls";
import Link from "@/components/SiteLink";
function useSave() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function save(body, done) {
    setBusy(true);
    setError("");
    try {
      await request("progress/study", body);
      done?.();
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    save,
    alert: error ? (
      <p role="alert" className="text-error">
        {error}
      </p>
    ) : null,
  };
}
export function PersonalNote({ copy: c, attempt, question, initial }) {
  const { busy, save, alert } = useSave();
  const [value, set] = useState(initial?.text || ""),
    [saved, flag] = useState(!!initial);
  return (
    <details className="rounded-xl bg-tint px-4 py-3">
      <summary className="cursor-pointer text-sm font-bold">
        {saved ? "✓ " + c.note : c.save + " · " + c.note}
      </summary>
      <div className="mt-3 grid gap-3">
        <label className="field">
          {c.note}
          <textarea value={value} rows={2} maxLength={600} onChange={(e) => set(e.target.value)} />
        </label>
        <div className="flex gap-3">
          <button
            type="button"
            className="btn btn-small btn-primary"
            disabled={busy}
            onClick={() =>
              save({ action: "note", attempt, question, text: value }, () => flag(true))
            }
          >
            {c.save}
          </button>
          {saved && (
            <button
              type="button"
              className="text-link"
              disabled={busy}
              onClick={() =>
                save({ action: "remove", question }, () => {
                  set("");
                  flag(false);
                })
              }
            >
              {c.remove}
            </button>
          )}
        </div>
        {alert}
      </div>
    </details>
  );
}
export function Daily({ copy: c, plan, initial, beginner }) {
  const { busy, save, alert } = useSave();
  const [time, set] = useState(String(initial));
  const items = plan.tasks.slice(0, Math.floor(+time / 5));
  const extra = Number(time) - items.length * 5;
  return (
    <div className="panel grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="h4">{c.plan}</h2>
          <p className="body-small text-muted">
            {c.due} · {plan.due}
          </p>
        </div>
        <div className="w-52 max-w-full">
          <SelectField
            label={c.time}
            disabled={busy}
            value={time}
            choices={Object.fromEntries([5, 10, 15, 20, 30].map((t) => [t, t + " min"]))}
            onChange={(v) => save({ action: "minutes", minutes: Number(v) }, () => set(v))}
          />
        </div>
      </div>
      {beginner ? (
        <Link className="text-link" href="/diagnostico">
          {c.start} · {c.diagnostic} →
        </Link>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {items.map((task, i) => {
            const minutes =
              5 +
              Math.floor(extra / 5 / items.length) * 5 +
              (i < (extra / 5) % items.length ? 5 : 0);
            return (
              <div className="grid content-between gap-3 rounded-xl bg-tint p-4" key={task.id}>
                <div>
                  <p className="text-xs font-bold text-secondary">
                    {minutes} min · {c[task.reason]}
                  </p>
                  <Link
                    className="mt-1 block font-bold hover:underline"
                    href={"/gramatica/" + task.slug}
                  >
                    {task.title}
                  </Link>
                </div>
                {c.reviewNow && task.reason === "due" && plan.dueRule?.topic === task.id ? (
                  <Begin
                    data={{
                      mode: "retry",
                      topic: task.id,
                      objective: plan.dueRule.objective,
                      attempt: plan.dueRule.attempt,
                      revision: plan.dueRule.revision,
                      count: 5,
                    }}
                    small
                  >
                    {c.reviewNow}
                  </Begin>
                ) : (
                  <Begin
                    data={{ mode: "mixed", topic: task.id, count: Math.min(20, minutes) }}
                    small
                  >
                    {c.start}
                  </Begin>
                )}
              </div>
            );
          })}
        </div>
      )}
      {alert}
    </div>
  );
}
export function Consent({ initial, copy: c }) {
  const { busy, save, alert } = useSave();
  const [value, set] = useState(initial);
  return (
    <div className="panel grid gap-4">
      <h2 className="h4">{c.reminders}</h2>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={value}
          disabled={busy}
          className="mt-1"
          onChange={() => save({ action: "consent", allow: !value }, () => set(!value))}
        />
        {c.consent}
      </label>
      {alert}
      <Link className="text-link" href="/formularios/privacidad">
        {c.rights}
      </Link>
    </div>
  );
}
export function Print({ label }) {
  return (
    <button
      className="btn btn-small btn-primary-outline print:hidden"
      type="button"
      onClick={() => window.print()}
    >
      {label}
    </button>
  );
}

export function ReviewGoal({ copy: c, initial, completed }) {
  const { busy, save, alert } = useSave();
  const [goal, setGoal] = useState(initial);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <strong>
          {c.practiceCount} · {completed}/{goal}
        </strong>
        <SelectField
          label={c.weeklyReviews}
          choices={{ 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }}
          value={String(goal)}
          onChange={(value) =>
            save({ action: "weeklyGoal", goal: Number(value) }, () => setGoal(Number(value)))
          }
          disabled={busy}
        />
      </div>
      <progress aria-label={c.practiceCount} max={goal} value={Math.min(goal, completed)} />
      {alert}
    </div>
  );
}
