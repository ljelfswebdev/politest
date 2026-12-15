import { ensure } from "./structure.js";
import { validateExamQuestion } from "./validation.js";
import { safeNext } from "../learning/constants.js";

function fields(obj, keys) {
  return Object.fromEntries(
    keys.split(" ").map((key) => {
      const val = obj?.[key];
      ensure(
        typeof val === "string" &&
          Boolean(val.trim()) &&
          val.length <= 1500 &&
          !/[<>\u0000]/.test(val),
        "exam." + key,
      );
      return [key, val.trim()];
    }),
  );
}
function pdf(url) {
  ensure(
    typeof url === "string" &&
      url.length <= 600 &&
      /^https:\/\/[a-z0-9.-]+\/[\w.%/-]+\.pdf(?:#page=[1-9]\d{0,2})?$/i.test(url),
    "PDF",
  );
  return url;
}
export function validateExam(x) {
  const copy = fields(
    x,
    "nav label title intro findings method modelA modelB keyText missing calculator correct errors blank invalid button",
  );
  const player = fields(
    x.player,
    "review pace net onTarget passed below reserve reserveNotice substitution noReserve excluded threshold formula format cumulative mix",
  );
  ensure(player.substitution.includes("{n}"), "exam.substitution");
  ensure(
    Array.isArray(x.sessions) && x.sessions.length > 0 && x.sessions.length <= 100,
    "exam.sessions",
  );
  const sessions = x.sessions.map((row) => {
    const s = fields(row, "year title focus reviewText reviewLink");
    ensure(/^20\d\d$/.test(s.year) && safeNext(s.reviewLink, ""), "exam.sessions");
    return {
      ...s,
      paperA: pdf(row.paperA),
      paperB: pdf(row.paperB),
      keyPdf: row.keyPdf === "" ? "" : pdf(row.keyPdf),
    };
  });
  ensure(
    new Set(sessions.flatMap((s) => [s.paperA, s.paperB])).size === sessions.length * 2,
    "exam.sessions",
  );
  return { ...copy, player, sessions };
}
export function validateSiteExam(site) {
  const { exam, demos } = site.fields;
  if (!exam) return;
  validateExam(exam);
  ensure(Array.isArray(site.diagnostic) && site.diagnostic.length === 10, "diagnostic");
  ensure(Array.isArray(demos) && demos.length >= 3, "demos");
  for (const q of [...site.diagnostic, ...demos.slice(0, 3)]) {
    validateExamQuestion(q, q.id);
    ensure(
      new Set(q.options.map((o) => o.text.trim().toLowerCase())).size === 4 &&
        new Set(q.options.map((o) => o.id)).size === 4,
      q.id,
    );
  }
}
