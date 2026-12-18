"use client";
import { useState } from "react";
import SelectField from "@/components/ui/SelectField";
import { score } from "@/lib/learning/constants";
import { scoreLabel, scoredCount } from "@/lib/learning/exam";
import { request } from "@/lib/client";

export default function AnswerSheet({ keyPdf, labels: s, exam: c }) {
  const [model, setModel] = useState("A"),
    [answers, set] = useState({}),
    [result, mark] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  function reset() {
    set({});
    mark(null);
    fail("");
  }
  async function check() {
    wait(true);
    fail("");
    try {
      mark(
        await request("exam/mark", {
          keyPdf,
          model,
          answers: Array.from({ length: scoredCount + 1 }, (_, i) => answers[i] || ""),
        }),
      );
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-4 border-y border-line py-5">
      <h3 className="h5">{s.answerSheet}</h3>
      <SelectField
        choices={{ A: c.modelA, B: c.modelB }}
        label={s.selectPaper}
        value={model}
        disabled={busy}
        onChange={(v) => {
          reset();
          setModel(v);
        }}
      />
      <p className="text-sm text-muted">{c.player.reserveNotice}</p>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {Array.from({ length: scoredCount + 1 }, (_, i) => (
          <div
            key={i}
            role="group"
            aria-label={String(i + 1)}
            className="flex flex-wrap items-center gap-1"
          >
            {i === scoredCount && <b className="w-full">{c.player.reserve}</b>}
            <b className="w-6 tabular-nums">{i + 1}</b>
            {["A", "B", "C", "D"].map((letter) => (
              <button
                key={letter}
                type="button"
                disabled={busy || !!result}
                aria-pressed={answers[i] === letter}
                aria-label={i + 1 + " " + letter}
                className={
                  "btn btn-small size-11 shrink-0 px-0! " +
                  (answers[i] === letter ? "btn-primary" : "btn-primary-outline")
                }
                onClick={() => set({ ...answers, [i]: answers[i] === letter ? "" : letter })}
              >
                {letter}
              </button>
            ))}
            {result && (
              <b className="ml-1" aria-label={c.keyText + " " + result.key[i]}>
                {answers[i] === result.key[i] ? "✓" : "→ " + result.key[i]}
              </b>
            )}
          </div>
        ))}
      </div>
      <div aria-live="polite">
        {error ||
          (result && (
            <div className="grid gap-2 rounded-xl bg-navy p-5 text-white">
              <strong className="h3 text-tertiary">{score(result)}</strong>
              <span>
                {result.correct} {c.correct} · {result.incorrect} {c.errors} · {result.blank}{" "}
                {c.blank}
              </span>
              <span>
                {scoreLabel(result, c.player)} · {c.player.noReserve}
              </span>
            </div>
          ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {!result && (
          <button
            type="button"
            disabled={busy || !Object.values(answers).some(Boolean)}
            className="btn btn-primary"
            onClick={check}
          >
            {s.markPaper}
          </button>
        )}
        <button type="button" disabled={busy} className="btn btn-primary-outline" onClick={reset}>
          {s.reset}
        </button>
      </div>
    </div>
  );
}
