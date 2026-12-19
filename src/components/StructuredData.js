import { headers } from "next/headers";
import { siteUrl } from "@/lib/auth";
export default async function StructuredData({ type, path, name, description, details = {} }) {
  const data = {
    "@context": "https://schema.org",
    "@type": type,
    url: siteUrl() + path,
    name,
    description,
    inLanguage: "es-ES",
    ...details,
  };
  return (
    <script
      nonce={(await headers()).get("x-nonce") || undefined}
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
