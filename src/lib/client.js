import { requiresConfirmation } from "./security-policy.js";

// Sharing one channel per tab avoids reloading the tab that initiated sign-out.
let channel;
export function logoutChannel() {
  if (typeof window === "undefined" || typeof BroadcastChannel !== "function") return null;
  channel ??= new BroadcastChannel("politest-auth");
  return channel;
}

export async function request(path, body = {}, method = "POST") {
  if (requiresConfirmation(path, body.action)) {
    const confirmationPassword = await new Promise((resolve) => {
      window.dispatchEvent(new CustomEvent("politest:confirm", { detail: { path, resolve } }));
    });
    if (!confirmationPassword) throw new Error("Operación cancelada.");
    body = { ...body, confirmed: true, confirmationPassword };
  }
  let r;
  try {
    r = await fetch("/api/" + path, {
      method,
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Sin conexión. Vuelve a intentarlo.");
  }
  const data = await r.json().catch(() => ({ error: "No se pudo conectar con el servidor." }));
  if (!r.ok || data.error) {
    const e = new Error(data.error);
    e.status = r.status;
    throw e;
  }
  if (["auth/logout", "auth/logout-all", "auth/delete", "auth/passkey-remove"].includes(path)) {
    try {
      sessionStorage.clear();
      logoutChannel()?.postMessage("logout");
    } catch {
      // Storage can be disabled by the browser.
    }
  }
  return data;
}
