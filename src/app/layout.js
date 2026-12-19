import { brand } from "@/lib/brand";
import StyleRegistry from "@/components/ui/StyleRegistry";
import { headers } from "next/headers";
import Script from "next/script";
import localFont from "next/font/local";
import "@/styles/globals.css";
import { siteUrl, demo } from "@/lib/auth";
const dm = localFont({
  src: "../fonts/DM-Sans-Variable.woff2",
  display: "swap",
  weight: "100 1000",
  variable: "--font-dm-sans",
});
export const metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: brand, template: "%s | " + brand },
  openGraph: { siteName: brand, locale: "es_ES" },
};
// Apply the saved choice before the first paint, including hard navigations
// into the practice player. The only input is the local light/dark preference.
const themeScript = `(() => {
  const set = value => document.documentElement.dataset.theme = value === "dark" ? "dark" : "light";
  const allowed = () => document.cookie.split("; ").includes("politest_consent=allow");
  try { if(allowed()) set(localStorage.getItem("politest:theme")); } catch {}
  window.addEventListener("storage", event => {
    if (event.key === "politest:theme" && allowed()) set(event.newValue);
  });
})();`;
export default async function Root({ children }) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  return (
    <html
      lang="es-ES"
      className={dm.variable}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <Script nonce={nonce} id="politest-theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
      </head>
      <body>
        {demo && (
          <div className="bg-tertiary text-night px-5 py-2 text-center text-sm font-bold">
            Demostración local · Los datos se borran al reiniciar. Usa datos ficticios.
          </div>
        )}
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-100 focus:bg-surface focus:p-4"
          href="#contenido"
        >
          <span className="skip-es">Saltar al contenido</span>
          <span className="skip-en" lang="en">
            Skip to content
          </span>
        </a>
        <StyleRegistry>{children}</StyleRegistry>
      </body>
    </html>
  );
}
