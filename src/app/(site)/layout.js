import { marketingActive } from "@/lib/marketing/control";
import Campaign from "@/components/Campaign";
import CookiePreferences from "@/components/CookiePreferences";
import { groupLinks, publicMenus } from "@/lib/admin/structure";
import { siteFields } from "@/lib/admin/site";
import { TimerProvider } from "@/components/account/StudyTimer";
import Header from "@/components/Header";
import Link, { NavigationProvider } from "@/components/SiteLink";
import { Brand } from "@/components/ui/Shared";
import { session } from "@/lib/auth";
export default async function Site({ children }) {
  const [{ user }, { general, menus, cookieBanner, studio }, marketing] = await Promise.all([
    session(),
    siteFields(),
    marketingActive(),
  ]);
  const { header, mobile, footer } = publicMenus(general, menus);
  return (
    <TimerProvider>
      <NavigationProvider>
        {marketing && <Campaign />}
        <div className="site-frame flex flex-col">
          <Header signedIn={!!user} nav={groupLinks(header)} mobileLinks={groupLinks(mobile)} />
          <main id="contenido" className="grow">
            {children}
          </main>
          <footer className="bg-night py-12 text-white">
            <div className="container">
              <div className="grid gap-8">
                <div className="flex flex-wrap items-center justify-between gap-7">
                  <Brand light />
                  <nav
                    aria-label="Pie de página"
                    className="flex flex-wrap gap-x-7 gap-y-4 text-sm font-semibold"
                  >
                    {footer.map(({ link, label }, i) => (
                      <Link key={link + i} href={link} className="hover:underline">
                        {label}
                      </Link>
                    ))}
                  </nav>
                </div>
                <div className="flex flex-wrap justify-between gap-4 border-t border-white/20 pt-7 text-sm text-cloud">
                  <p>{general.footer}</p>
                  {cookieBanner && (
                    <CookiePreferences copy={cookieBanner} measurement={studio?.measurement} />
                  )}
                </div>
              </div>
            </div>
          </footer>
        </div>
      </NavigationProvider>
    </TimerProvider>
  );
}

export const dynamic = "force-dynamic";
