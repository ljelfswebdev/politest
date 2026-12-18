"use client";
import { useState } from "react";
import { request } from "@/lib/client";
import SelectField from "@/components/ui/SelectField";
import Link from "@/components/SiteLink";
import { normalizeQuery } from "@/lib/learning/topic-filter";
function Matching({ cards, c }) {
  const [selected, pick] = useState(""),
    [wrong, miss] = useState(""),
    [right, done] = useState([]);
  const items = [];
  for (const item of cards)
    if (items.length < 5 && !items.some((x) => x.es === item.es)) items.push(item);
  const answers = [...items.slice(2), ...items.slice(0, 2)];
  if (answers.length === 2) answers.reverse();
  return (
    <div className="panel grid gap-4">
      <h2 className="h4">
        {c.match} · {right.length}/{items.length}
      </h2>
      <div className="grid grid-cols-2 gap-3">
        {[items, answers].map((group, j) => (
          <div className="grid gap-2" key={j}>
            {group.map((x) => (
              <button
                key={x.id}
                type="button"
                lang={j ? "es" : "en"}
                className={
                  "min-h-16 rounded-xl border p-2 text-sm font-bold wrap-anywhere disabled:opacity-50 sm:p-4 " +
                  (selected === x.id && !j
                    ? "bg-brand text-white"
                    : wrong === x.id && j
                      ? "border-error text-error"
                      : "border-line bg-tint")
                }
                aria-pressed={j ? undefined : selected === x.id}
                disabled={right.includes(x.id)}
                onClick={() => {
                  miss("");
                  if (!j) pick(x.id);
                  else if (selected === x.id) {
                    done([...right, x.id]);
                    pick("");
                  } else miss(x.id);
                }}
              >
                {right.includes(x.id) ? "✓ " : ""}
                {x[j ? "es" : "en"]}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p role="status">{wrong ? c.again : right.length === items.length ? c.goal : ""}</p>
    </div>
  );
}
function Pack({ cards, c, words, save, signed, busy }) {
  const [i, set] = useState(0),
    [revealed, flip] = useState(false),
    [mode, toggle] = useState(false);
  const pos = i % Math.max(1, cards.length),
    x = cards[pos];
  if (!x) return <p className="panel">{c.empty}</p>;
  function next() {
    flip(false);
    set((pos + (mode ? 5 : 1)) % cards.length);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {[c.cards, c.match].map((s, j) => (
          <button
            key={s}
            type="button"
            aria-pressed={mode === !!j}
            className={"btn btn-small " + (mode === !!j ? "btn-primary" : "btn-primary-outline")}
            onClick={() => {
              toggle(!!j);
              flip(false);
              set(0);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {mode ? (
        <Matching key={x.id} cards={[...cards.slice(pos), ...cards.slice(0, pos)]} c={c} />
      ) : (
        <div className="rounded-panel bg-navy px-6 py-9 text-white sm:p-10">
          <div className="flex justify-between gap-3 text-sm font-bold text-tertiary">
            <span>{x.deck}</span>
            <span>
              {pos + 1} / {cards.length}
            </span>
          </div>
          <h2 lang="en" className="h2 mt-7">
            {x.en}
          </h2>
          <p className="mt-4 text-lg text-cloud" lang="en">
            {x.example}
          </p>
          <div className="mt-6 min-h-24 border-t border-white/20 pt-5" aria-live="polite">
            {revealed ? (
              <>
                <strong className="h4 text-tertiary">{x.es}</strong>
                <p className="mt-2">{x.tip}</p>
              </>
            ) : (
              <button className="btn btn-tertiary" onClick={() => flip(true)}>
                {c.reveal}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {!mode &&
          (signed ? (
            ["save", "again", "known"].map((state) => (
              <button
                type="button"
                key={state}
                disabled={busy}
                className="btn btn-small btn-primary-outline"
                aria-pressed={words[x.id] === state}
                onClick={() => save(x.id, words[x.id] === state ? "remove" : state)}
              >
                {words[x.id] === state ? "✓ " : ""}
                {c[state]}
              </button>
            ))
          ) : (
            <Link className="text-link" href="/registro?next=/vocabulario">
              {c.save} · {c.notebook}
            </Link>
          ))}
        <button type="button" className="btn btn-primary ml-auto" onClick={next}>
          {mode ? c.newSet : c.next} →
        </button>
      </div>
    </div>
  );
}
export default function Vocabulary({ decks, copy: c, initial, signed }) {
  const [deck, choose] = useState(""),
    [filter, view] = useState(""),
    [q, search] = useState(""),
    [words, change] = useState(initial),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const cards = decks
    .filter((d) => !deck || deck === d.id)
    .flatMap((d) => d.cards.map((x) => ({ ...x, deck: d.name })))
    .filter(
      (x) =>
        (!filter || (filter === "saved" ? words[x.id] : words[x.id] === filter)) &&
        normalizeQuery(x.es + " " + x.en).includes(normalizeQuery(q)),
    );
  async function save(id, state) {
    wait(true);
    fail("");
    try {
      const res = await request("progress/study", { action: "word", id, state });
      change({ ...words, [id]: res.word });
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(260px,1fr)_2fr]">
      <div className="panel grid gap-4">
        <SelectField
          label={c.deck}
          choices={{ "": c.all, ...Object.fromEntries(decks.map((d) => [d.id, d.name])) }}
          value={deck}
          onChange={choose}
        />
        <label className="field">
          {c.search}
          <input type="search" value={q} onChange={(e) => search(e.target.value)} />
        </label>
        {signed && (
          <SelectField
            label={c.notebook}
            value={filter}
            onChange={view}
            choices={{ "": c.all, saved: c.notebook, again: c.again, known: c.known }}
          />
        )}
        <button
          type="button"
          className="text-link justify-self-start"
          onClick={() => {
            choose("");
            view("");
            search("");
          }}
        >
          {c.reset}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
      <Pack key={[deck, filter, q].join("/")} {...{ cards, c, words, save, signed, busy }} />
    </div>
  );
}
