"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../ui/Language";
import { logoutChannel, request } from "@/lib/client";
import { brand } from "@/lib/brand";

const descriptions = {
  "admin/tier": ["Cambiar el plan del alumno", "Change student access"],
  "admin/role": ["Cambiar permisos del equipo", "Change staff permissions"],
  "admin/backup": ["Descargar todo el contenido", "Download all content"],
  "admin/export": ["Descargar material de examen", "Download exam material"],
  "admin/workflow": ["Confirmar cambio editorial", "Confirm editorial change"],
  "admin/site": ["Actualizar el sitio público", "Update the public site"],
  "admin/blog": ["Cambiar la publicación", "Change post publication"],
  "admin/marketing": ["Actualizar la campaña", "Update the campaign"],
  "admin/commit": ["Guardar los borradores", "Save drafts"],
  "auth/passkey-register": ["Añadir clave de acceso", "Add passkey"],
  "auth/passkey-remove": ["Eliminar todas las claves de acceso", "Delete all passkeys"],
};

export function ConfirmationDialog() {
  const dialog = useRef(null);
  const pending = useRef(null);
  const [title, setTitle] = useState("");
  const en = useLanguage().lang === "en";
  useEffect(() => {
    function open({ detail }) {
      if (pending.current) return detail.resolve(null);
      pending.current = detail;
      setTitle(descriptions[detail.path][en ? 1 : 0]);
      dialog.current.showModal();
    }
    window.addEventListener("politest:confirm", open);
    return () => {
      window.removeEventListener("politest:confirm", open);
      pending.current?.resolve(null);
      pending.current = null;
    };
  }, [en]);
  function close(password) {
    pending.current?.resolve(password);
    pending.current = null;
    dialog.current.querySelector("form").reset();
    dialog.current.close();
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={() => close(null)}
      className="panel m-auto w-full max-w-md backdrop:bg-black/50"
    >
      <form
        method="dialog"
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          close(new FormData(event.currentTarget).get("password"));
        }}
      >
        <h2 className="h4" id="confirm-title">
          {title}
        </h2>
        <label className="field">
          {en ? "Current password" : "Contraseña actual"}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <div className="flex gap-3">
          <button type="button" className="btn btn-primary-outline" onClick={() => close(null)}>
            {en ? "Cancel" : "Cancelar"}
          </button>
          <button className="btn btn-primary">{en ? "Confirm" : "Confirmar"}</button>
        </div>
      </form>
    </dialog>
  );
}

export function ExportButton({ id, backup = false, children }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    try {
      const data = await request(backup ? "admin/backup" : "admin/export", { id });
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = (backup ? brand + "-Catalogue" : id || "grammar-bank") + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        className={backup ? "btn btn-primary-outline" : "text-link"}
        onClick={download}
        disabled={busy}
      >
        {children}
      </button>
      {error && (
        <p role="alert" className="text-error">
          {t(error)}
        </p>
      )}
    </div>
  );
}

export function PasskeyButton({ action, next }) {
  const { lang, t } = useLanguage();
  const en = lang === "en";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const labels = {
    login: en ? "Sign in with a passkey" : "Entrar con clave de acceso",
    add: en ? "Add a passkey" : "Añadir clave de acceso",
    remove: en ? "Remove all passkeys and sign out" : "Eliminar todas las claves y cerrar sesión",
  };
  async function run() {
    setBusy(true);
    setError("");
    try {
      if (action === "remove") {
        await request("auth/passkey-remove");
        location.replace("/login");
        return;
      }
      const { startRegistration, startAuthentication } = await import("@simplewebauthn/browser");
      if (action === "add") {
        const optionsJSON = await request("auth/passkey-register");
        const response = await startRegistration({ optionsJSON });
        await request("auth/passkey-save", { response });
        location.reload();
      } else {
        const optionsJSON = await request("auth/passkey-start");
        const response = await startAuthentication({ optionsJSON });
        const result = await request("auth/passkey-login", { response, next });
        location.assign(result.next);
      }
    } catch (e) {
      setError(
        e.status
          ? t(e.message)
          : en
            ? "Passkey operation cancelled or unavailable."
            : "Operación cancelada o no disponible.",
      );
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <button type="button" className="btn btn-primary-outline" onClick={run} disabled={busy}>
        {labels[action]}
      </button>
      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function SessionControls({ sessions, passkeys }) {
  const en = useLanguage().lang === "en";
  const [error, setError] = useState("");
  async function revoke(handle) {
    try {
      if (handle) {
        await request("auth/revoke", { handle });
        location.reload();
      } else {
        await request("auth/logout-all");
        location.replace("/");
      }
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <div className="panel grid gap-5">
      <h2 className="h4">{en ? "Active sessions" : "Sesiones activas"}</h2>
      {sessions.map((row) => (
        <div key={row.handle} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong>{row.device}</strong>
            <p className="body-small text-muted">
              {new Date(row.lastSeen).toLocaleString(en ? "en-GB" : "es-ES", {
                timeZone: "Europe/Madrid",
              })}{" "}
              (Madrid)
            </p>
          </div>
          {row.current ? (
            <span>{en ? "This device" : "Este dispositivo"}</span>
          ) : (
            <button className="text-link" onClick={() => revoke(row.handle)}>
              {en ? "Sign out" : "Cerrar sesión"}
            </button>
          )}
        </div>
      ))}
      <button className="btn btn-primary-outline" onClick={() => revoke()}>
        {en ? "Sign out everywhere" : "Cerrar sesión en todos los dispositivos"}
      </button>
      {error && (
        <p className="text-error" role="alert">
          {error}
        </p>
      )}
      {passkeys !== undefined && (
        <>
          <h2 className="h4">
            {en ? "Passkeys" : "Claves de acceso"} ({passkeys})
          </h2>
          {passkeys < 5 && <PasskeyButton action="add" />}
          {passkeys > 0 && <PasskeyButton action="remove" />}
        </>
      )}
    </div>
  );
}

// Revalidate private pages restored from browser history or left open in another tab.
export function SessionGuard({ staff = false }) {
  useEffect(() => {
    function onShow(event) {
      if (event.persisted) location.reload();
    }
    const channel = logoutChannel();
    function onLogout() {
      try {
        sessionStorage.clear();
      } finally {
        location.reload();
      }
    }
    channel?.addEventListener("message", onLogout);
    window.addEventListener("pageshow", onShow);
    // Reload only when a tab has been hidden for the entire staff idle window.
    let hiddenAt = document.hidden ? Date.now() : null;
    function visibility() {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= 30 * 60000) location.reload();
    }
    if (staff) document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      channel?.removeEventListener("message", onLogout);
      window.removeEventListener("pageshow", onShow);
    };
  }, [staff]);
  return null;
}
