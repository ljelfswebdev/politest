"use client";
import { ConfirmationDialog, SessionControls, PasskeyButton } from "./Security";
import { track } from "@/components/Campaign";
import { useLanguage } from "../ui/Language";
import Link from "@/components/SiteLink";
import { useState } from "react";
import { request } from "@/lib/client";
import { preferences } from "@/lib/learning/constants";
import PasswordField from "../ui/PasswordField";
import SelectField from "@/components/ui/SelectField";
import Icon from "../ui/Icon";
export function Form({
  path,
  label,
  children,
  data = {},
  variant = "primary",
  reload = false,
  onSuccess,
}) {
  const { t } = useLanguage();
  const [state, set] = useState({});
  async function submit(e) {
    e.preventDefault();
    if (state.busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (path === "auth/register" && values.password !== values.confirmPassword) {
      set({ error: "Las contraseñas no coinciden." });
      e.currentTarget.elements.namedItem("confirmPassword")?.focus();
      return;
    }
    if (path === "auth/delete") {
      if (!window.confirm("¿Eliminar tu cuenta y todos tus intentos de forma permanente?")) return;
      values.confirmed = true;
    }
    set({ busy: true });
    try {
      const input = { ...values, ...data };
      if (path === "auth/reset" || path === "auth/verify")
        input.token ||= new URLSearchParams(location.hash.slice(1)).get("token");
      const result = await request(path, input);
      if (path === "auth/register") track("register");
      if (result.next || result.url) {
        const destination = result.next || result.url;
        if (["auth/reset", "auth/verify", "auth/logout", "auth/delete"].includes(path))
          location.replace(destination);
        else location.assign(destination);
        return;
      }
      if (reload) {
        location.reload();
        return;
      }
      onSuccess?.();
      set({ message: result.message || "Cambios guardados." });
    } catch (err) {
      set({ error: err.message });
    }
  }
  return (
    <form
      method="post"
      className="grid min-w-0 gap-5"
      onSubmit={submit}
      onChange={() => {
        if (state.message || state.error) set({});
      }}
    >
      {children}
      {state.error && (
        <p role="alert" className="font-medium text-error">
          {t(state.error)}
        </p>
      )}
      {state.message && (
        <p role="status" className="text-success">
          {t(state.message)}
        </p>
      )}
      <button
        className={
          "btn " +
          { primary: "btn-primary", gold: "btn-tertiary", outline: "btn-primary-outline" }[variant]
        }
        disabled={state.busy}
        aria-busy={!!state.busy}
      >
        {state.busy ? t("Un momento…") : label}
        {variant === "gold" && <Icon name="arrow" />}
      </button>
    </form>
  );
}
function PasswordInput({ id, name, label, current = false }) {
  const [value, setValue] = useState("");
  return (
    <PasswordField
      id={id}
      name={name}
      label={label}
      required
      value={value}
      minLength={current ? 1 : 15}
      autoComplete={current ? "current-password" : "new-password"}
      onChange={setValue}
    />
  );
}

function NewPasswordFields({ register = false }) {
  const { t } = useLanguage();
  return (
    <>
      <PasswordInput
        id={register ? "password" : "new-password"}
        name="password"
        label={
          register
            ? "Contraseña (mínimo 15 caracteres)"
            : t("Nueva contraseña (mínimo 15 caracteres)")
        }
      />
      <PasswordInput
        id="confirm-password"
        name="confirmPassword"
        label={register ? "Confirma tu contraseña" : t("Confirma la nueva contraseña")}
      />
    </>
  );
}

export function ChangePassword({ email }) {
  const { t } = useLanguage();
  const [revision, clear] = useState(0);
  return (
    <div className="panel grid gap-5">
      <div className="grid gap-2">
        <h2 className="h4">{t("Cambiar contraseña")}</h2>
        <p className="body-small text-muted">
          {t("Al cambiarla, se cerrará la sesión en tus otros dispositivos.")}
        </p>
      </div>
      <Form
        path="auth/password"
        label={t("Guardar nueva contraseña")}
        onSuccess={() => clear((v) => v + 1)}
      >
        <div key={revision} className="grid min-w-0 gap-5">
          <input type="hidden" autoComplete="username" value={email} readOnly />
          <PasswordInput
            id="current-password"
            name="currentPassword"
            current
            label={t("Contraseña actual")}
          />
          <div className="grid min-w-0 gap-5 md:grid-cols-2">
            <NewPasswordFields />
          </div>
          <Link className="text-link w-fit" href="/recuperar">
            {t("He olvidado mi contraseña")}
          </Link>
        </div>
      </Form>
    </div>
  );
}

export function Access({ action, next, token, staff = false, mailReady, copy, resetDone = false }) {
  const { t } = useLanguage();
  const signIn = action === "login",
    register = action === "register";
  const query = next ? "?next=" + encodeURIComponent(next) : "";
  return (
    <div className="panel grid w-full max-w-[510px] gap-6">
      <div className="grid gap-3">
        <h1 className="h2">{staff ? t("Acceso del equipo") : copy.title}</h1>
        <p className="text-muted">
          {staff ? t("Usa tu correo y contraseña de administrador.") : copy.intro}
        </p>
      </div>
      {signIn && resetDone && (
        <p className="rounded-xl bg-tint p-4 font-semibold" role="status">
          {t("Contraseña actualizada. Inicia sesión con tu nueva contraseña.")}
        </p>
      )}
      {action === "forgot" && !mailReady ? (
        <p role="status">
          La recuperación por correo aún no está activa.{" "}
          <Link href="/ayuda" className="text-link">
            Consultar ayuda
          </Link>
        </p>
      ) : (
        <Form
          path={"auth/" + action}
          label={staff ? t("Iniciar sesión") : copy.button}
          data={{ next, token, staff }}
          variant="gold"
        >
          {(signIn || register || action === "forgot") && (
            <input
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
          )}
          {register && (
            <label className="field">
              Nombre
              <input name="name" required maxLength={65} autoComplete="given-name" />
            </label>
          )}
          {(signIn || register || action === "forgot") && (
            <label className="field">
              {t("Correo electrónico")}
              <input type="email" name="email" required autoComplete="email" />
            </label>
          )}
          {signIn && (
            <PasswordInput id="password" name="password" current label={t("Contraseña")} />
          )}
          {(register || action === "reset") && <NewPasswordFields register={register} />}
          {signIn && (
            <Link className="text-link w-fit" href="/recuperar">
              {t("He olvidado mi contraseña")}
            </Link>
          )}
          {register && (
            <p className="body-small text-muted">
              Al continuar aceptas las{" "}
              <Link href="/condiciones" className="text-link">
                condiciones
              </Link>
              . Consulta cómo tratamos tus datos en{" "}
              <Link href="/privacidad" className="text-link">
                privacidad
              </Link>
              .
            </p>
          )}
        </Form>
      )}
      {action === "reset" && (
        <Link className="text-link w-fit" href="/recuperar">
          Solicitar otro enlace
        </Link>
      )}
      {staff && signIn && <PasskeyButton action="login" next={next} />}
      {!staff && (
        <p className="border-t border-line pt-5 text-center">
          {signIn ? "¿Aún no tienes cuenta? " : "¿Ya tienes cuenta? "}
          <Link className="text-link" href={(signIn ? "/registro" : "/login") + query}>
            {signIn ? "Crear cuenta" : "Iniciar sesión"}
          </Link>
        </p>
      )}
    </div>
  );
}
export function Profile({ profile, profiles, mailReady }) {
  const [password, set] = useState("");
  return (
    <div className="grid gap-5">
      <div className="panel grid gap-5">
        <h2 className="h4">{profile.email}</h2>
        {!profile.verified &&
          (mailReady ? (
            <Form path="auth/resend" label="Enviar enlace de verificación" variant="outline" />
          ) : (
            <p>Verificación pendiente. El envío de correo aún no está activo.</p>
          ))}
        <Form path="auth/profile" label="Guardar perfil" reload>
          <label className="field">
            Nombre
            <input name="name" required defaultValue={profile.name} />
          </label>
          {profiles.length === 1 ? (
            <input type="hidden" name="route" value={profiles[0].id} />
          ) : (
            <SelectField
              name="route"
              label="Examen"
              choices={{
                unknown: "Aún no lo sé",
                ...Object.fromEntries(profiles.map((r) => [r.id, r.title])),
              }}
              defaultValue={profile.route}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="field">
              Fecha del examen de inglés
              <input name="examDate" type="date" defaultValue={profile.examDate || ""} />
            </label>
            <label className="field">
              Objetivo semanal (días)
              <input
                name="goal"
                min={1}
                max={7}
                type="number"
                defaultValue={profile.goal}
                required
              />
            </label>
            <SelectField
              name="zone"
              label="Zona horaria"
              choices={{ "Europe/Madrid": "Península y Baleares", "Atlantic/Canary": "Canarias" }}
              defaultValue={profile.zone}
            />
            <SelectField
              name="preference"
              label="Explicaciones"
              choices={preferences}
              defaultValue={profile.preference}
            />
          </div>
        </Form>
      </div>
      {profile.verified && <ChangePassword email={profile.email} />}
      <SessionControls sessions={profile.sessions} passkeys={profile.passkeys} />
      {profile.passkeys !== undefined && <ConfirmationDialog />}
      <div className="panel grid justify-items-start gap-4">
        <h2 className="h4">Tus datos</h2>
        {profile.verified && (
          <a href="/api/progress?export=1" download className="text-link">
            Descargar mis datos
          </a>
        )}
        <details>
          <summary className="font-bold text-error">Eliminar mi cuenta</summary>
          <div className="mt-4">
            <Form path="auth/delete" label="Eliminar definitivamente" variant="outline">
              <p>Se eliminarán tu cuenta y todos tus intentos.</p>
              <PasswordField
                id="confirm"
                label="Confirma tu contraseña"
                name="password"
                required
                value={password}
                onChange={set}
              />
            </Form>
          </div>
        </details>
      </div>
    </div>
  );
}
