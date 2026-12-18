"use client";
import { useState } from "react";
import { Begin } from "./Controls";
import SelectField from "@/components/ui/SelectField";
import Link from "@/components/SiteLink";
export default function Mix({ copy: c, topics, signed }) {
  const [topic, setTopic] = useState(""),
    [difficulty, setDifficulty] = useState(""),
    [filter, setFilter] = useState(""),
    [count, setCount] = useState("10"),
    [end, setEnd] = useState(false);
  const saved = filter === "saved";
  return (
    <div className="panel grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h4">{c.mixed}</h2>
        <Link className="text-link" href="/vocabulario">
          {c.vocabulary} →
        </Link>
      </div>
      <p className="body-small text-muted">{c.mixIntro}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_.6fr]">
        <SelectField
          label={c.topic}
          value={saved ? "" : topic}
          onChange={setTopic}
          disabled={saved}
          choices={{ "": c.all, ...Object.fromEntries(topics.map((t) => [t.id, t.title.es])) }}
        />
        <SelectField
          label={c.level}
          value={saved ? "" : difficulty}
          onChange={setDifficulty}
          disabled={saved}
          choices={{ "": c.all, easy: "Fácil", medium: "Medio", hard: "Difícil" }}
        />
        <SelectField
          label={c.deck}
          value={filter}
          onChange={setFilter}
          choices={{
            "": c.all,
            unseen: c.unseen,
            errors: c.errors,
            ...(signed ? { saved: c.saved, bookmarks: c.choicesSaved } : {}),
          }}
        />
        <SelectField
          label={c.quantity}
          value={count}
          onChange={setCount}
          choices={{ 5: "5", 10: "10", 20: "20" }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex gap-2 text-sm font-bold">
          <input type="checkbox" checked={end} onChange={(e) => setEnd(e.target.checked)} />{" "}
          {c.correctionAtEnd}
        </label>
        <Begin
          key={[count, filter, topic, difficulty].join("/")}
          data={{
            mode: saved ? "saved" : "mixed",
            topic,
            difficulty,
            filter,
            count: Number(count),
            feedback: end ? "end" : "immediate",
          }}
        >
          {c.start}
        </Begin>
      </div>
    </div>
  );
}
