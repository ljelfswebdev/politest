// Only configured deployment values may be used to construct links in email.
// A preview must never produce a password reset URL for a different environment.
const local = "http://localhost:3000";
function httpsOrigin(value) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    return null;
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(url.hostname) || url.hostname.endsWith(".localhost"))
    return null;
  return url.origin;
}
export function siteOrigin(env = process.env) {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  const production = env.VERCEL_ENV === "production";
  const preview = env.VERCEL_ENV === "preview";
  const hostname = production ? env.VERCEL_PROJECT_PRODUCTION_URL : preview ? env.VERCEL_URL : null;
  const deployment = hostname && httpsOrigin("https://" + hostname);
  if (preview && deployment) return deployment;
  const explicit = httpsOrigin(configured);
  if (explicit) return explicit;
  if (production && deployment) return deployment;
  if (production || preview)
    throw Error("Configura NEXT_PUBLIC_SITE_URL con el dominio HTTPS del despliegue.");
  const url = new URL(configured || local);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw Error("Revisa NEXT_PUBLIC_SITE_URL.");
  return url.origin;
}
export const hasLaunchDomain = (env) => !!httpsOrigin(siteOrigin(env));
