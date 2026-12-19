function Reasons({ rows, copy }) {
  return (
    <ul className="grid gap-2">
      {rows.map((item) => (
        <li key={item.letter} className="rounded-lg bg-surface p-3 text-sm">
          <strong className={item.correct ? "text-success" : "text-error"}>
            {item.correct ? "✓" : "✕"} {item.letter} · <span lang="en">{item.text}</span>
          </strong>
          {item.selected && <span> · Tu respuesta</span>}
          {item.discarded && <span> · {copy.eliminated}</span>}
          <p className="mt-1">{item.reason}</p>
        </li>
      ))}
    </ul>
  );
}

export default function Feedback({ c, review = false, copy = undefined, hinted = false }) {
  const primary = c.reasoning
    ?.filter((o) => o.selected || o.correct || o.discarded)
    .sort(
      (a, b) => Number(b.selected) - Number(a.selected) || Number(b.correct) - Number(a.correct),
    );
  const rest = c.reasoning?.filter((o) => !primary.includes(o));
  return (
    <div
      role={review ? undefined : "status"}
      className={
        "answer-feedback grid gap-2 rounded-xl p-4 " +
        (c.correct === null ? "bg-background" : c.correct ? "bg-success/10" : "bg-error/10")
      }
    >
      {!review && (
        <strong className={c.correct ? "text-success" : "text-error"}>
          {c.correct
            ? "¡Correcto!"
            : c.pairs
              ? c.sorted
                ? "Revisa los grupos"
                : "Revisa las parejas"
              : "Revisa tu respuesta"}
        </strong>
      )}
      {hinted && copy?.hinted && <span className="text-sm">{copy.hinted}</span>}
      {primary?.length && copy?.moreReasons ? (
        <>
          {!primary.some((row) => row.selected) && <p>{c.given}</p>}
          <Reasons rows={primary} copy={copy} />
          {!primary.some((o) => o.reason === c.feedback.es) && <p>{c.feedback.es}</p>}
          <p className="text-muted" lang="en">
            {c.feedback.en}
          </p>
          {!!rest.length && (
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">
                {copy.moreReasons}
              </summary>
              <Reasons rows={rest} copy={copy} />
            </details>
          )}
        </>
      ) : (
        <>
          {c.pairs ? (
            <div className="grid gap-2">
              <strong>
                {c.pairs.filter((p) => p.correct).length} de {c.pairs.length}{" "}
                {c.sorted ? "tarjetas correctas" : "parejas correctas"}
              </strong>
              {c.pairs.map((p) => (
                <div className="rounded-lg bg-surface p-3 text-sm" key={p.es}>
                  <b className={p.correct ? "text-success" : "text-error"}>
                    {p.correct ? "✓" : "✕"} {p.es}
                  </b>
                  {!p.correct && p.given && (
                    <span className="ml-2 text-muted line-through" lang="en">
                      {p.given}
                    </span>
                  )}
                  <span className="ml-2 font-semibold" lang="en">
                    {p.answer}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <>
              {review && (
                <p>
                  Tu respuesta ·{" "}
                  <strong lang="en" className="whitespace-pre-line">
                    {c.given}
                  </strong>
                </p>
              )}
              {c.note && <p>{c.note}</p>}
              {(!c.correct || c.alternatives?.length > 0) && (
                <p>
                  {c.correct === null || c.alternatives ? "Ejemplo" : "Respuesta correcta"} ·{" "}
                  <strong lang="en" className="whitespace-pre-line">
                    {c.answer}
                  </strong>
                </p>
              )}
              {!!c.alternatives?.length && (
                <details>
                  <summary className="text-sm font-semibold">Otras respuestas válidas</summary>
                  <ul className="list-disc pl-5" lang="en">
                    {c.alternatives.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
          {!c.reasoning?.some((o) => o.correct && o.reason === c.feedback.es) && (
            <p>{c.feedback.es}</p>
          )}
          <p className="text-muted" lang="en">
            {c.feedback.en}
          </p>
          {c.reasoning && (
            <ul className="mt-1 grid gap-2">
              {c.reasoning.map((item, i) => (
                <li key={i} className="rounded-lg bg-surface p-3 text-sm">
                  <strong className={item.correct ? "text-success" : "text-error"}>
                    {item.correct ? "✓" : "✕"} {String.fromCharCode(65 + i)} ·{" "}
                    <span lang="en">{item.text}</span>
                  </strong>
                  <p className="mt-1">{item.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
