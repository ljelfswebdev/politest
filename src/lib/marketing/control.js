import { deployment } from "../deployment.js";
import { randomUUID } from "node:crypto";
import { store, update } from "../db.js";
import { dayKey } from "../learning/progress.js";
import { RequestError } from "../request-error.js";
export function connections(env = process.env) {
  const live =
    deployment(env) === "production" &&
    env.POLITEST_DISABLE_EXTERNAL !== "1" &&
    env.POLITEST_DEMO !== "1";
  // Keep production data separate from sandbox drafts even while jobs are disabled.
  const allowed = live && env.POLITEST_MARKETING === "enabled";
  return {
    live,
    allowed,
    ai: allowed && !!env.POLITEST_MARKETING_OPENAI_KEY,
    cron: allowed && (env.CRON_SECRET?.length || 0) >= 32,
    instagram:
      allowed &&
      !!env.POLITEST_INSTAGRAM_TOKEN &&
      /^\d+$/.test(env.POLITEST_INSTAGRAM_USER_ID || "") &&
      env.SITE_ACCESS_REQUIRED !== "1" &&
      !env.SITE_ACCESS_SHA256,
  };
}

export function check(ok, message = "Revisa los datos de marketing.", status = 422) {
  if (!ok) throw new RequestError(message, status);
}

export function text(value, max, required = false) {
  const s = value ?? "";
  check(typeof s === "string" && s.length <= max && (!required || s.trim()));
  return s.trim();
}

export function line(value, max, required = false) {
  const s = text(value, max, required);
  check(!/[\r\n\0]/.test(s));
  return s;
}

export function number(value, max, min = 0) {
  check(Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}

export function scope(env = process.env) {
  return connections(env).live ? "production" : "sandbox";
}

export function collection(kind, env = process.env) {
  return "marketing_" + scope(env) + "_" + kind;
}

const defaults = {
  enabled: false,
  paused: false,
  daily: 50,
  monthly: 1000,
  articles: 2,
  focus: "",
  revision: 0,
  v: 0,
};

function id(env) {
  return "marketing-" + scope(env);
}

export async function control(env = process.env) {
  return (await store().get("settings", id(env))) || { ...defaults, _id: id(env) };
}

export function periods(now) {
  const day = dayKey(now);
  const monday = new Date(day + "T00:00:00Z");
  const weekday = monday.getUTCDay() || 7;
  monday.setUTCDate(monday.getUTCDate() - weekday + 1);
  return { day, month: day.slice(0, 7), week: monday.toISOString().slice(0, 10), weekday };
}

export function counters(settings, now) {
  const { day, month, week } = periods(now);
  const old = settings.usage || {};
  return {
    day,
    month,
    week,
    prospects: old.day === day ? old.prospects || 0 : 0,
    today: old.day === day ? old.today : 0,
    spent: old.month === month ? old.spent : 0,
    articles: old.week === week ? old.articles : 0,
  };
}

export async function configure(actor, input, env = process.env, now = Date.now()) {
  const configId = id(env);
  await store().insertMissing("settings", [{ ...defaults, _id: configId, v: 1 }]);
  return update("settings", configId, (current) => {
    // A stop request always wins, even from a stale tab. Ledger activity does not stale the form.
    const stop = input.action === "toggle" && input.enabled === false;
    const pause = input.action === "pause" && input.paused === true;
    check(
      stop || pause || input.revision === current.revision,
      "Recarga el panel de marketing.",
      409,
    );
    const next = {
      ...current,
      updated: now,
      actor: actor._id,
      revision: current.revision + 1,
    };
    if (input.action === "toggle") {
      check(typeof input.enabled === "boolean");
      const ready = connections(env);
      if (input.enabled) {
        check(ready.cron && ready.ai, "Falta la conexión de producción.", 409);
        if (current.paused) {
          check(!current.enabled && input.resume === true, "Confirma la reanudación.", 409);
          next.paused = false;
        }
        next.started = now;
      }
      next.enabled = input.enabled;
    } else if (input.action === "pause") {
      check(typeof input.paused === "boolean");
      next.paused = input.paused;
    } else {
      check(input.action === "preferences");
      Object.assign(next, {
        focus: line(input.focus, 120),
        daily: number(input.daily, 50),
        monthly: number(input.monthly, 1000),
        articles: number(input.articles, 2),
      });
      check(next.daily <= next.monthly);
    }
    return next;
  });
}

export function active(settings, env = process.env) {
  return connections(env).allowed && settings.enabled === true && !settings.paused;
}

export async function marketingActive(env = process.env) {
  return connections(env).allowed && active(await control(env), env);
}

export function assertActive(settings, env, ai = false) {
  const ready = connections(env);
  check(active(settings, env), "Marketing en pausa.", 409);
  if (ai) check(ready.ai, "IA en pausa o sin conectar.", 409);
}

// The ledger is in integer microdollars. Reserve using the same CAS as the launch switch.
// A lost response or process crash keeps its reservation until the period expires.
export async function reserve(kind, env, now) {
  const token = randomUUID();
  const research = kind === "research";
  const cost = research ? 100000 : 20000;
  const saved = await update("settings", id(env), (current) => {
    assertActive(current, env, true);
    const usage = counters(current, now);
    check(
      usage.today + cost <= current.daily * 10000 && usage.spent + cost <= current.monthly * 10000,
      "Presupuesto insuficiente para reservar esta solicitud.",
      409,
    );
    if (research) {
      check(usage.prospects < 10, "Límite diario de investigación alcanzado.", 409);
      usage.prospects += 10;
    }
    if (kind === "article") {
      check(usage.articles < current.articles, "Límite semanal de artículos alcanzado.", 409);
      usage.articles++;
    }
    usage.today += cost;
    usage.spent += cost;
    const holds = (current.holds || []).filter((h) => h.month === usage.month);
    holds.push({ token, cost, day: usage.day, month: usage.month, kind });
    return { ...current, usage, holds };
  });
  return saved.holds.find((h) => h.token === token);
}

export async function settle(hold, cost, env) {
  await update("settings", id(env), (current) => {
    const holds = current.holds.filter((h) => h.token !== hold.token);
    if (holds.length === current.holds.length) return null;
    const usage = { ...current.usage };
    if (usage.month === hold.month) usage.spent += cost - hold.cost;
    if (usage.day === hold.day) {
      usage.today += cost - hold.cost;
    }
    return { ...current, holds, usage, paused: current.paused || cost > hold.cost };
  });
}
