"use client";
import { useRouter } from "next/navigation";
import { useLeaveGuard } from "../SiteLink";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Image from "next/image";
import { request } from "@/lib/client";
import { answered as hasAnswer, formats, questionImageAlt } from "@/lib/learning/exercises";

import { Response } from "./Response";
import Feedback from "./Feedback";
import { Section, Tag } from "../ui/Shared";
import Icon from "../ui/Icon";
import Modal from "../ui/Modal";

export function Report({ attempt, id, translation = false }) {
  const [message, set] = useState("");
  return (
    <div>
      <button
        type="button"
        className="min-h-11 text-sm font-semibold text-muted underline underline-offset-4"
        disabled={!!message}
        onClick={async () => {
          try {
            await request("attempts/" + attempt + "/report", { id, translation });
            set("Aviso enviado");
          } catch (e) {
            set(e.status === 409 ? "Ya has avisado al equipo" : e.message);
          }
        }}
      >
        {message || (translation ? "Enviar mi traducción para revisión" : "Informar de un error")}
      </button>
    </div>
  );
}
export default function Player({ initial, logged, instructions, exam, copy }) {
  const [a, set] = useState(initial),
    [index, select] = useState(initial.index),
    [values, change] = useState(initial.answers);
  const [discarded, setDiscarded] = useState(initial.discarded || {});
  const [modal, show] = useState(""),
    [status, note] = useState("Guardado"),
    [failed, fail] = useState(""),
    [busy, wait] = useState(false);
  const [remaining, clock] = useState(
    initial.deadline ? Math.ceil((initial.deadline - initial.serverTime) / 1000) : null,
  );
  const version = useRef(initial.v),
    queue = useRef(Promise.resolve()),
    draft = useRef(null),
    delay = useRef(null),
    quitting = useRef(false),
    blocked = useRef(null),
    heading = useRef(null);
  const q = a.questions[index],
    id = q.id,
    answer = values[id] || "",
    correction = a.corrections[id];
  const n = a.questions.length,
    answered = a.questions.filter((q) => hasAnswer(q, values[q.id])).length;
  const base = "attempts/" + a.id,
    result = "/resultados/" + a.id;
  const router = useRouter();
  const destination = useRef(null);
  const leave = useCallback((href) => {
    if (quitting.current) return;
    destination.current = href;
    show("exit");
  }, []);
  useLeaveGuard(leave);
  const go = useCallback(
    (url) => {
      quitting.current = true;
      if (/^https:\/\//i.test(url)) window.location.assign(url);
      else router.replace(url);
    },
    [router],
  );
  const finish = useCallback(
    async (expired) => {
      try {
        wait(true);
        await request(base + "/submit", expired ? {} : { v: version.current });
        go(result);
      } catch (e) {
        fail(e.message);
        wait(false);
        show("");
      }
    },
    [base, go, result],
  );
  // Browser history can leave the route without firing a link event.
  const savePending = useEffectEvent(() => {
    if (draft.current && !quitting.current) void flush();
  });
  useEffect(() => {
    function onHistory() {
      savePending();
    }
    function before(e) {
      if (!quitting.current && (initial.deadline || draft.current)) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", before);
    window.addEventListener("popstate", onHistory);
    const start = performance.now();
    const timer =
      initial.deadline &&
      setInterval(() => {
        const time = initial.deadline - initial.serverTime - (performance.now() - start);
        clock(Math.max(0, Math.ceil(time / 1000)));
        if (time <= 0) {
          clearInterval(timer);
          finish(true);
        }
      }, 500);
    return () => {
      clearTimeout(delay.current);
      clearInterval(timer);
      window.removeEventListener("beforeunload", before);
      window.removeEventListener("popstate", onHistory);
    };
  }, [initial, finish]);
  const close = useCallback(() => show(""), []);
  function save(patch) {
    clearTimeout(delay.current);
    note("Guardando…");
    const packet = {
      request:
        crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
      index,
      ...patch,
    };
    queue.current = queue.current.then(async () => {
      if (blocked.current) return false;
      try {
        const next = await request(base, { ...packet, v: version.current }, "PATCH");
        if (next.submitted) {
          go(result);
          return false;
        }
        version.current = next.v;
        set(next);
        note("Guardado");
        fail("");
        return true;
      } catch (e) {
        blocked.current = packet;
        note("Sin guardar");
        fail(e.message);
        return false;
      }
    });
    return queue.current;
  }
  function input(value, immediate) {
    change({ ...values, [id]: value });
    clearTimeout(delay.current);
    draft.current = { index, value };
    note("Guardando…");
    if (immediate) flush();
    else delay.current = setTimeout(() => flush(), 450);
  }
  function flush(extra = {}) {
    const patch = { ...draft.current, ...extra };
    draft.current = null;
    clearTimeout(delay.current);
    return Object.keys(patch).length ? save(patch) : queue.current;
  }
  async function move(target, check = false) {
    wait(true);
    const ok = await flush({ value: answer, commit: check && a.practice });
    if (ok && target !== index && (await save({ index: target }))) {
      select(target);
      heading.current?.focus();
      window.scrollTo({ top: 0 });
    }
    wait(false);
  }
  async function confirm() {
    if (remaining === 0) return finish(true);
    wait(true);
    const ok = await flush({ value: answer });
    if (ok) {
      if (modal === "exit") return go(destination.current || (logged ? "/mi-cuenta" : "/"));
      else return finish(false);
    }
    wait(false);
    show("");
  }
  const off = busy || !!failed || remaining === 0;
  const canCheck = a.practice && !correction && hasAnswer(q, answer);
  return (
    <>
      <div className="border-b border-line bg-surface">
        <div className="container">
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <h1 className="h5 flex min-w-0 items-center gap-3">
              <Icon name="paper" className="text-secondary" />
              {a.title}
            </h1>
            <div className="flex items-center gap-4">
              {remaining !== null && (
                <strong className="flex items-center gap-2 tabular-nums" role="timer">
                  <Icon name="clock" />
                  {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
                </strong>
              )}
              <button className="btn btn-primary-outline btn-small" onClick={() => leave(null)}>
                Salir <Icon name="exit" size={17} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <Section
        spacing="small"
        layout="mx-auto grid max-w-[1120px] grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]"
      >
        <div className="panel grid grid-cols-1 gap-4 sm:gap-5">
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-secondary" ref={heading} tabIndex={-1}>
                {a.exam && index === n - 1
                  ? exam.reserve
                  : "Pregunta " + (index + 1) + " de " + (a.exam ? n - 1 : n)}
              </span>
              <span role="status" className="body-small text-muted">
                {status}
              </span>
            </div>
            <progress aria-label="Preguntas respondidas" max={n} value={answered} />
          </div>
          {failed && (
            <div role="alert" className="grid gap-3 text-error">
              <p>{failed}</p>
              <div className="flex flex-wrap gap-3">
                <button className="btn btn-primary-outline" onClick={() => location.reload()}>
                  Recargar intento
                </button>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    if (remaining === 0) return finish(true);
                    const pending = blocked.current;
                    blocked.current = null;
                    fail("");
                    if (pending) await save({ ...pending, value: answer });
                  }}
                >
                  Reintentar
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tag>
              {q.group || formats[q.type] || (q.options ? "Elige una opción" : "Completa la frase")}
            </Tag>
            <button
              disabled={off}
              aria-pressed={!!a.flags[id]}
              className="flex min-h-11 items-center gap-2 text-sm font-bold text-muted aria-pressed:text-secondary"
              onClick={() => flush({ flag: !a.flags[id] })}
            >
              <Icon name="flag" filled={a.flags[id]} />
              {a.flags[id] ? "Marcada" : "Marcar para revisar"}
            </button>
          </div>
          {a.exam && index === n - 1 && (
            <p className="body-small rounded-lg bg-tint p-3">{exam.reserveNotice}</p>
          )}
          {q.passage && (
            <div lang="en" className="rounded-xl bg-background p-5 leading-7 whitespace-pre-line">
              {q.passage}
            </div>
          )}
          {q.image && (
            <Image
              src={q.image}
              sizes="(max-width:768px) 90vw,700px"
              width={1086}
              height={362}
              alt={questionImageAlt(q)}
            />
          )}
          {instructions[q.type] && (
            <details className="text-sm" key={"help" + id}>
              <summary className="w-fit font-bold text-secondary">¿Cómo se hace?</summary>
              <p className="mt-2 rounded-lg bg-background p-3">{instructions[q.type]}</p>
            </details>
          )}
          {!a.practice && copy?.checkLater && (
            <p className="body-small text-muted">{copy.checkLater}</p>
          )}
          {a.repeat && copy?.repeatNotice && (
            <p className="body-small text-muted">{copy.repeatNotice}</p>
          )}
          <Response
            copy={copy}
            discarded={discarded[id] || []}
            onDiscard={
              a.practice && copy?.discard && !correction
                ? (option) => {
                    const prior = discarded[id] || [];
                    const next = prior.includes(option)
                      ? prior.filter((key) => key !== option)
                      : [...prior, option];
                    setDiscarded({ ...discarded, [id]: next });
                    flush({ discarded: next });
                  }
                : undefined
            }
            key={id}
            q={q}
            instruction={instructions[q.type]}
            answer={answer}
            input={input}
            correction={correction}
            disabled={off}
            onCheck={canCheck ? () => move(index, true) : undefined}
          />
          {q.options && answer && !correction && (
            <button
              className="min-h-11 justify-self-start text-sm font-semibold text-secondary underline"
              disabled={off}
              onClick={() => input("", true)}
            >
              Dejar en blanco
            </button>
          )}
          {a.practice &&
            a.stage === "easy" &&
            !correction &&
            (a.hints[id] ? (
              <p role="status" className="rounded-lg bg-background p-4">
                {a.hints[id]}
              </p>
            ) : (
              <button
                disabled={off}
                className="flex min-h-11 items-center gap-2 justify-self-start font-semibold text-secondary"
                onClick={() => flush({ hint: true })}
              >
                <Icon name="bulb" />
                Ver pista
              </button>
            ))}
          {correction && <Feedback c={correction} copy={copy} hinted={!!a.hints[id]} />}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <button
              className="btn btn-primary-outline"
              disabled={!index || off}
              onClick={() => move(index - 1)}
            >
              Anterior
            </button>
            {canCheck ? (
              <button className="btn btn-tertiary" disabled={off} onClick={() => move(index, true)}>
                Comprobar
              </button>
            ) : index < n - 1 ? (
              <button className="btn btn-tertiary" disabled={off} onClick={() => move(index + 1)}>
                {hasAnswer(q, answer) ? "Siguiente" : "Saltar"}
                <Icon name="arrow" />
              </button>
            ) : (
              <button className="btn btn-tertiary" disabled={off} onClick={() => show("finish")}>
                Finalizar
              </button>
            )}
          </div>
        </div>
        <aside className="panel grid gap-5 p-5 lg:sticky lg:top-6">
          <div>
            <h2 className="h5">Preguntas</h2>
            <p className="mt-1 text-sm text-muted">
              {a.practice ? "Corrección al comprobar" : "Corrección al entregar"}
            </p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1.5">
            {a.questions.map((item, i) => (
              <button
                key={item.id}
                aria-label={`${a.exam && i === n - 1 ? exam.reserve : "Pregunta " + (i + 1)}${a.flags[item.id] ? ", marcada" : ""}${hasAnswer(item, values[item.id]) ? ", respondida" : values[item.id] ? ", incompleta" : ""}`}
                aria-current={index === i ? "step" : undefined}
                disabled={off}
                className={
                  "relative min-h-11 rounded-lg border text-sm font-bold aria-[current]:border-secondary aria-[current]:bg-brand aria-[current]:text-white " +
                  (a.corrections[item.id]
                    ? a.corrections[item.id].correct
                      ? "border-success bg-success/10 text-success"
                      : "border-error bg-error/10 text-error"
                    : hasAnswer(item, values[item.id])
                      ? "border-tint bg-tint text-secondary"
                      : "border-line")
                }
                onClick={() => move(i)}
              >
                {a.exam && i === n - 1 ? "R" : i + 1}
                {a.flags[item.id] && (
                  <span className="absolute top-1 right-1 size-2 rounded-full bg-tertiary" />
                )}
              </button>
            ))}
          </div>
          <p className="body-small text-muted">
            {answered} {answered === 1 ? "respondida" : "respondidas"} · {n - answered} en blanco
            <br />
            {Object.values(a.flags).filter(Boolean).length} marcadas
            {a.repeat && " · Con preguntas repetidas"}
          </p>
          <button className="btn btn-primary-outline" disabled={off} onClick={() => show("finish")}>
            Entregar intento
          </button>
          <Report
            key={id + String(!!correction)}
            id={id}
            attempt={a.id}
            translation={q.type === "translation" && correction?.correct === false}
          />
        </aside>
      </Section>
      <Modal
        open={!!modal}
        onClose={close}
        title={modal === "exit" ? "¿Salir del ejercicio?" : "¿Entregar tus respuestas?"}
      >
        <p>
          {modal === "exit"
            ? "Podrás retomar el intento desde la misma cuenta o este navegador. " +
              (a.deadline ? "El cronómetro seguirá en marcha." : "")
            : a.exam
              ? `Has respondido ${answered} de ${n}. ${exam.reserveNotice}`
              : `Has respondido ${answered} de ${n}. Las preguntas en blanco o incompletas cuentan en el total.`}
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary-outline" onClick={close}>
            Volver
          </button>
          <button className="btn btn-tertiary" disabled={busy} onClick={confirm}>
            {modal === "exit" ? "Guardar y salir" : "Confirmar entrega"}
          </button>
        </div>
      </Modal>
    </>
  );
}
