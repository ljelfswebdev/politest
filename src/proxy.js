import { brand } from "./lib/brand.js";
import { NextResponse } from "next/server.js";
import { getAdminPath } from "./lib/admin-path.js";
import {
  requiresSiteAccess,
  validAccessDigest,
  validSiteAuthorization,
  isServiceRequest,
} from "./lib/preview-access.js";

function securityPolicy(nonce) {
  const isDevelopment = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com",
    "font-src 'self' data:",
    "connect-src 'self' https://api.cloudinary.com",
    "media-src 'self' https://res.cloudinary.com",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'self'",
    "worker-src 'self' blob:",
  ].join("; ");
}

function privateResponse(response) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("CDN-Cache-Control", "no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.append("Vary", "Authorization");
  return response;
}

function route(request, forwarded) {
  const admin = getAdminPath();
  const pathname = request.nextUrl.pathname;
  if (pathname === `/${admin}` || pathname.startsWith(`/${admin}/`)) {
    const url = request.nextUrl.clone();
    url.pathname = `/cms-internal${pathname.slice(admin.length + 1)}`;
    return NextResponse.rewrite(url, forwarded);
  }
  if (pathname === "/cms-internal" || pathname.startsWith("/cms-internal/")) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next(forwarded);
}

export async function proxy(request) {
  const path = request.nextUrl.pathname;
  if (process.env.POLITEST_MAINTENANCE === "1" && path !== "/api/stripe/webhook") {
    return privateResponse(
      new Response("Servicio temporalmente no disponible.", {
        status: 503,
        headers: { "Retry-After": "300" },
      }),
    );
  }
  const gated = requiresSiteAccess(process.env, request.nextUrl.hostname);
  if (gated && isServiceRequest(request)) return privateResponse(NextResponse.next());
  if (gated) {
    if (!validAccessDigest(process.env.SITE_ACCESS_SHA256)) {
      return privateResponse(new Response("El sitio privado no está disponible.", { status: 503 }));
    }
    if (
      !(await validSiteAuthorization(
        request.headers.get("authorization"),
        process.env.SITE_ACCESS_SHA256,
      ))
    ) {
      return privateResponse(
        new Response("Inicia sesión para ver este sitio privado.", {
          status: 401,
          headers: { "WWW-Authenticate": `Basic realm="${brand}", charset="UTF-8"` },
        }),
      );
    }
  }
  const headers = new Headers(request.headers);
  if (gated) headers.delete("authorization");
  const api = path.startsWith("/api/");
  const document =
    !api &&
    !path.startsWith("/_next/") &&
    !/\.(?:woff2?|png|jpe?g|webp|avif|ico|css|js|pdf)$/i.test(path);
  let policy;
  if (document) {
    const nonce = btoa(crypto.randomUUID());
    policy = securityPolicy(nonce);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", policy);
  }
  const response = route(request, { request: { headers } });
  if (policy) response.headers.set("Content-Security-Policy", policy);
  if (
    gated ||
    api ||
    path === "/" + getAdminPath() ||
    path.startsWith("/" + getAdminPath() + "/") ||
    /^\/(mi-cuenta|intentos|resultados|verificar|restablecer|login|recuperar|registro)(\/|$)/.test(
      path,
    )
  )
    return privateResponse(response);
  if (document) response.headers.set("Cache-Control", "private, no-store");
  return response;
}

// Omitting matcher also protects public assets, Next.js bundles and image URLs.
