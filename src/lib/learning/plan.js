import { rankedErrors } from "./coaching.js";
import { stageList, stages } from "./constants.js";
import { stageResult } from "./progress.js";
import { permitted } from "../billing/access.js";
export function resumeAttempt(history, user, now = Date.now()) {
  return history
    .filter(
      (a) =>
        a.mode !== "offline" &&
        !a.submitted &&
        (!a.deadline || a.deadline > now) &&
        permitted(a, user),
    )
    .sort((a, b) => (b.lastActive ?? b.started) - (a.lastActive ?? a.started))[0];
}
export function nextTask(history, lessons, user, settings) {
  const draft = resumeAttempt(history, user);
  if (draft)
    return {
      title: draft.title,
      href: "/intentos/" + draft._id,
      text: "Continúa donde lo dejaste. Tus respuestas están guardadas.",
    };
  if (!history.length)
    return {
      title: settings.diagnosticPage.label,
      text: settings.diagnosticPage.intro,
      href: "/diagnostico",
    };
  const last = history.find((a) => a.topic);
  const allowed = lessons.filter((l) => permitted(l, user));
  if (settings.exam && ["diagnostic", "paper", "mixed"].includes(history[0].mode)) {
    const missed = rankedErrors(history[0].results || [], allowed, user)[0]?.item;
    const recommended = allowed.find((t) => t.id === missed?.topic);
    if (recommended)
      return {
        title: recommended.title.en,
        href: "/gramatica/" + recommended.slug + "#" + missed.block,
        text: settings.exam.player.review,
      };
  }
  const latest = allowed.find((l) => l.id === last?.topic);
  if (latest && last.mode === "focus") {
    const next = { easy: "medium", medium: "hard" }[last.stage];
    if (!next && latest.level === "Examen")
      return {
        title: latest.title.en,
        href: "/gramatica/" + latest.slug + "#practica",
        text: settings.exam.player.cumulative,
      };
    return {
      title: latest.title.en,
      href: "/practicar/" + latest.slug + "?tipo=" + last.format + "&nivel=" + (next || "hard"),
      text: next
        ? "Sigue con el nivel " + stages[next] + "."
        : "Prueba otro tipo de ejercicio de este tema.",
    };
  }
  for (const t of [allowed.find((l) => l.id === last?.topic), ...allowed].filter(Boolean)) {
    const stage = stageList.find((s) => !stageResult(history, t.id, s).done);
    if (stage)
      return {
        title: t.title.en,
        text: "Siguiente paso · " + stages[stage] + " · 10 preguntas",
        href: "/gramatica/" + t.slug + "#practica",
      };
  }
  return {
    title: "Repaso rápido",
    href: "/practicar",
    text: "Refuerza lo aprendido con siete preguntas.",
  };
}
