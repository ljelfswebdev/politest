export const stages = {
  easy: "Fácil",
  medium: "Medio",
  hard: "Difícil",
  selfTest: "Ponte a prueba",
};
export const stageList = Object.keys(stages);
export const preferences = { es: "Español", en: "English", both: "En paralelo" };
export const fee = 499;
export const price = (fee / 100).toFixed(2).replace(".", ",") + " €";
export const monthlyPrice = (pricing) => pricing?.monthlyPrice || price;
export function routeName(id, profiles = []) {
  return (
    profiles.find((r) => r.id === id)?.title ||
    (profiles.length === 1 ? profiles[0].title : "Inglés")
  );
}
export const fmt = (date, zone = "Europe/Madrid") =>
  new Intl.DateTimeFormat("es-ES", {
    timeZone: zone,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
export const score = (s) =>
  s?.net != null
    ? s.net.toLocaleString("es-ES", { maximumFractionDigits: 2 }) + "/" + s.total
    : s?.total
      ? `${s.correct}/${s.total} · ${Math.round((s.correct / s.total) * 100)} %`
      : "Sin puntuación";
export const personalMenu = {
  "": "Resumen",
  progreso: "Mi progreso",
  ejercicios: "Ejercicios",
  simulacros: "Simulacros",
  errores: "Mis errores",
  guardados: "Guardados",
  suscripcion: "Mi plan",
  perfil: "Perfil",
};
export const sectionLink = (id) => "/mi-cuenta" + (id ? "/" + id : "");
export function safeNext(path, fallback = "/mi-cuenta") {
  return typeof path === "string" &&
    /^\/[a-z0-9/-]*(?:\?[^#]*)?(?:#.*)?$/i.test(path) &&
    !path.startsWith("//") &&
    !/[\p{Cc}]/u.test(path) &&
    !/[\\\s]/.test(path)
    ? path
    : fallback;
}
