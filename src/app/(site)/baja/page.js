import { notFound } from "next/navigation";
import { siteFields } from "@/lib/admin/site";
import { Section } from "@/components/ui/Shared";
import { Unsubscribe } from "@/components/Campaign";
export const metadata = { robots: { index: false, follow: false } };
export default async function Page() {
  const { studio } = await siteFields();
  if (!studio) notFound();
  return (
    <Section layout="grid gap-5 justify-items-start">
      <h1>{studio.reminders}</h1>
      <Unsubscribe copy={studio} />
    </Section>
  );
}
