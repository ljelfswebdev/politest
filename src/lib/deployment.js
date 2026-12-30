// Netlify exposes CONTEXT and DEPLOY_PRIME_URL at build time. Next inlines
// the two public deployment values in next.config.mjs for server requests.
export function netlifyContext(env = process.env) {
  const built =
    env === process.env ? process.env.POLITEST_NETLIFY_CONTEXT : env.POLITEST_NETLIFY_CONTEXT;
  if (built) return built;
  if (env.NETLIFY === "true" && env.CONTEXT !== "dev") return env.CONTEXT || "preview";
}

export function deployment(env = process.env) {
  const context = netlifyContext(env);
  if (context) return context === "production" ? "production" : "preview";
  return env.VERCEL_ENV;
}

export function previewUrl(env) {
  const built = env === process.env ? process.env.POLITEST_PREVIEW_URL : env.POLITEST_PREVIEW_URL;
  return built || env.DEPLOY_PRIME_URL;
}
