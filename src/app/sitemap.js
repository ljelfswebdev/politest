import { examPath } from "@/lib/learning/exam";
import { publicPosts } from "@/lib/blog/posts";
import { requestTime } from "@/lib/clock";
import { siteUrl, publicCatalogue } from "@/lib/auth";
export const dynamic = "force-dynamic";
export default async function sitemap() {
  const { profiles, lessons, papers, settings } = await publicCatalogue();
  return [
    "",
    "/blog",
    ...(settings.studio
      ? [
          "/vocabulario",
          "/calculadora",
          ...[...new Set(settings.exam.sessions.map((s) => s.year))].map(
            (year) => examPath + "/" + year,
          ),
        ]
      : []),
    ...(await publicPosts(requestTime())).map((post) => "/blog/" + post._id),
    "/requisitos",
    "/gramatica",
    "/practicar",
    ...lessons.map((t) => "/practicar/" + t.slug),
    "/como-practicar",
    "/simulacros",
    "/diagnostico",
    "/preguntas-frecuentes",
    "/precios",
    "/ayuda",
    ...(settings.forms ? ["/contacto"] : []),
    ...(settings.exam ? [examPath] : profiles.map((r) => "/certificados/" + r.id)),
    ...lessons.filter((t) => t.access === "free").map((t) => "/gramatica/" + t.slug),
    ...papers.filter((t) => t.access === "free").map((t) => "/simulacros/" + t.slug),
  ].map((path) => ({ url: siteUrl() + path }));
}
