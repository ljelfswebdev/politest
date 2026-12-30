"use client";

import { useEffect, useRef, useState } from "react";
import { request } from "@/lib/client";
import { plusTerms } from "@/lib/billing/periods";
import Link from "@/components/SiteLink";
import { track } from "../Campaign";
import PlusPrices from "../PlusPrices";

const account = "/mi-cuenta/suscripcion";

export default function BillingActions({ pricing, pending, resume, portal, cancel, refresh }) {
  const [busy, setBusy] = useState(refresh);
  const [error, setError] = useState("");
  const sending = useRef(false);

  async function run(action, body) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await request("billing/" + action, body);
      if (
        action === "status" &&
        result.active &&
        new URLSearchParams(window.location.search).get("pago") === "pendiente"
      ) {
        track("buyers");
      }
      if (result.url) window.location.assign(result.url);
      else window.location.replace(account);
    } catch (e) {
      setError(e.message);
      setBusy(false);
      sending.current = false;
    }
  }

  useEffect(() => {
    if (!refresh) return;
    const timer = setTimeout(() => run("status"), 250);
    return () => clearTimeout(timer);
  }, [refresh]);

  return (
    <div className="grid w-full max-w-xl min-w-0 gap-4">
      {pricing && (
        <div className="grid min-w-0 gap-4 rounded-panel bg-navy p-4 text-white sm:p-6">
          <h3 className="h4">{pricing.plusTitle}</h3>
          <p className="body-small text-cloud">
            Renovación automática por el periodo elegido. Puedes cancelar la renovación en tu
            cuenta.{" "}
            <Link className="underline" href="/condiciones">
              Condiciones
            </Link>
            {" · "}
            <Link className="underline" href="/privacidad">
              Privacidad
            </Link>
          </p>
          <PlusPrices
            pricing={pricing}
            action={({ months, total, label }) => (
              <button
                className="btn btn-tertiary w-full"
                type="button"
                disabled={busy}
                aria-label={"Contratar " + label + " por " + total}
                onClick={() =>
                  run("checkout", {
                    period: plusTerms.find((term) => term.months === months).period,
                  })
                }
              >
                Contratar por {total}
              </button>
            )}
          />
        </div>
      )}
      {pending && <p>Hay un pago pendiente. Comprueba su estado antes de iniciar otro.</p>}
      <div className="flex flex-wrap gap-3">
        {resume && (
          <button className="btn btn-primary" disabled={busy} onClick={() => run("resume")}>
            Continuar el pago
          </button>
        )}
        {pending && (
          <button
            className="btn btn-primary-outline"
            disabled={busy}
            onClick={() => run("abandon")}
          >
            Descartar pago pendiente
          </button>
        )}
        {portal && (
          <button className="btn btn-primary" disabled={busy} onClick={() => run("portal")}>
            Método de pago y facturas
          </button>
        )}
        {cancel && (
          <button
            className="btn btn-primary-outline"
            disabled={busy}
            onClick={() => run("portal", { cancel: true })}
          >
            Cancelar renovación
          </button>
        )}
        {(pending || portal || error) && (
          <button className="btn btn-primary-outline" disabled={busy} onClick={() => run("status")}>
            Actualizar estado
          </button>
        )}
      </div>
      {busy && <p role="status">Consultando con Stripe…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
