"use client";
import { useState } from "react";
import { examScore, scoreLabel, scoredCount } from "@/lib/learning/exam";
import { score } from "@/lib/learning/constants";

export default function ExamCalculator({ copy: c }) {
  const [counts, set] = useState({ correct: "", errors: "" });
  const blanks = scoredCount - Number(counts.correct) - Number(counts.errors);
  const valid = blanks >= 0 && Object.values(counts).every((n) => /^\d{0,2}$/.test(n));
  const result = examScore(Number(counts.correct), Number(counts.errors));
  const started = !!(counts.correct || counts.errors);
  return (
    <div className="panel grid content-start gap-4">
      <h2 className="h4">{c.calculator}</h2>
      <p className="text-sm text-muted">{c.player.formula}</p>
      <div className="grid grid-cols-2 gap-3">
        {Object.keys(counts).map((key) => (
          <label className="field" key={key}>
            {c[key]}
            <input
              inputMode="numeric"
              type="number"
              min="0"
              max={scoredCount}
              step="1"
              value={counts[key]}
              placeholder="0"
              aria-invalid={!valid}
              onChange={(e) => set({ ...counts, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="grid gap-2 rounded-xl bg-navy p-5 text-white" aria-live="polite" aria-atomic>
        {valid ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>{c.player.net}</span>
              <strong className="h3 text-tertiary tabular-nums">
                {score({ ...result, total: scoredCount })}
              </strong>
            </div>
            <span className="text-sm">
              {blanks} {c.blank}
              {started && " · " + scoreLabel(result, c.player)}
            </span>
          </>
        ) : (
          c.invalid
        )}
      </div>
      <p className="body-small text-muted">{c.player.threshold}</p>
    </div>
  );
}
