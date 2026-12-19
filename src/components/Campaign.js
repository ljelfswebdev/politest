"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { request } from "@/lib/client";
import { campaignAllowed, savePreference, readPreference } from "@/lib/preferences";

let enabled = false;

export function track(event) {
  try {
    if (!enabled || !campaignAllowed()) return;
    const q = new URLSearchParams(location.search);
    const source = q.get("utm_source"),
      campaign = q.get("utm_campaign");
    let ref = JSON.parse(readPreference("campaign") || "null");
    const today = new Date().toISOString().slice(0, 10);
    if (
      ["instagram", "partner", "email"].includes(source) &&
      /^[a-z0-9-]{1,80}$/.test(campaign || "") &&
      (!ref || source !== ref.source || campaign !== ref.campaign || ref.until < Date.now())
    ) {
      ref = {
        source,
        campaign,
        token: crypto.randomUUID(),
        day: today,
        until: Date.now() + 30 * 86400000,
      };
      savePreference("campaign", JSON.stringify(ref));
    }
    if (!ref) return;
    if (ref.until < Date.now()) {
      localStorage.removeItem("politest:campaign");
      return;
    }
    if (event === "visit" && ref.day !== today) event = "return";
    const marker = "politest:" + ref.token + ":" + today + ":" + event;
    if (sessionStorage.getItem(marker)) return;
    sessionStorage.setItem(marker, "1");
    void fetch("/api/marketing/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, token: ref.token, campaign: ref.campaign, source: ref.source }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}
function capture() {
  const path = location.pathname;
  track("visit");
  if (
    path === "/mi-cuenta/suscripcion" &&
    new URLSearchParams(location.search).get("pago") === "pendiente"
  )
    track("buyers");
  if (path.startsWith("/intentos/")) track("start");
  if (path.startsWith("/resultados/")) track("finish");
}
export default function Campaign() {
  const path = usePathname();
  useEffect(() => {
    enabled = true;
    capture();
    window.addEventListener("politest:consent", capture);
    return () => {
      enabled = false;
      window.removeEventListener("politest:consent", capture);
    };
  }, [path]);
  return null;
}
export function Unsubscribe({ copy: c }) {
  const [status, set] = useState("");
  async function stop() {
    set("busy");
    try {
      const result = await request("marketing/unsubscribe", { token: location.hash.slice(1) });
      set(result.ok ? "unsubscribeDone" : "unsubscribeInvalid");
    } catch {
      set("");
    }
  }
  return status && status !== "busy" ? (
    <p role="status">{c[status]}</p>
  ) : (
    <button type="button" disabled={status === "busy"} onClick={stop} className="btn btn-primary">
      {c.stopReminders}
    </button>
  );
}
