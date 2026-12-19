const store = globalThis.__cmsRateLimitStore || (globalThis.__cmsRateLimitStore = new Map());
let sharedFailureWarned = false;

function prune(now) {
  if (store.size < 5_000) return;
  for (const [key, entry] of store) if (entry.resetAt <= now) store.delete(key);
  while (store.size >= 10_000) store.delete(store.keys().next().value);
}

/**
 * Fixed-window limiter backed by MongoDB in production. A custom Redis/KV
 * adapter may be supplied via globalThis.__cmsRateLimitAdapter. A shared store
 * failure denies requests. Bounded memory is reserved for local development and tests.
 */
export async function rateLimit({ key, limit, windowMs }) {
  const adapter = globalThis.__cmsRateLimitAdapter;
  if (adapter?.consume) return adapter.consume({ key, limit, windowMs });
  if (process.env.NODE_ENV === "production" && !globalThis.__politestTestAdapter) {
    try {
      const [{ dbConnect }, { default: RateLimit }] = await Promise.all([
        import("./db.js"),
        import("../models/RateLimit.js"),
      ]);
      await dbConnect();
      const now = Date.now();
      const bucket = Math.floor(now / windowMs);
      const id = `${key}:${windowMs}:${bucket}`;
      const document = await RateLimit.findByIdAndUpdate(
        id,
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) },
        },
        { returnDocument: "after", upsert: true, lean: true },
      );
      return {
        allowed: document.count <= limit,
        async release() {
          await RateLimit.updateOne({ _id: id, count: { $gt: 0 } }, { $inc: { count: -1 } });
        },
        remaining: Math.max(0, limit - document.count),
        retryAfter: Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000)),
      };
    } catch {
      if (!sharedFailureWarned) {
        sharedFailureWarned = true;
        const { notifySecurity } = await import("./security-events.js");
        console.error(JSON.stringify({ level: "error", event: "rate_limit_shared_store_failed" }));
        await notifySecurity(
          process.env.SECURITY_ALERT_EMAIL || process.env.CONTACT_RECIPIENT_EMAIL,
          "Error del limitador de solicitudes",
          "Comprueba la conexión a MongoDB. Las solicitudes se han bloqueado temporalmente.",
        );
      }
      return { allowed: false, retryAfter: 60, remaining: 0 };
    }
  }
  const now = Date.now();
  prune(now);
  let entry = store.get(key);
  if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + windowMs };
  entry.count += 1;
  store.set(key, entry);
  return {
    allowed: entry.count <= limit,
    release() {
      entry.count = Math.max(0, entry.count - 1);
    },
    remaining: Math.max(0, limit - entry.count),
    retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

export function rateLimitResponse(result) {
  return Response.json(
    { error: "Demasiadas solicitudes. Vuelve a intentarlo más tarde." },
    {
      status: 429,
      headers: { "Retry-After": String(result.retryAfter), "Cache-Control": "no-store" },
    },
  );
}
