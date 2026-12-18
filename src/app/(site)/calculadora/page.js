import { notFound } from "next/navigation";
import { Section, Head, Action } from "@/components/ui/Shared";
import { siteFields } from "@/lib/admin/site";
import ExamCalculator from "@/components/learning/ExamCalculator";
export async function generateMetadata() {
  const { studio: c } = await siteFields();
  if (!c) notFound();
  return {
    title: c.calculator,
    description: c.calculatorIntro,
    alternates: { canonical: "/calculadora" },
  };
}
export default async function Page() {
  const { studio: c, exam } = await siteFields();
  if (!c) notFound();
  return (
    <Section layout="grid gap-7 lg:grid-cols-2 items-start">
      <div className="grid gap-5">
        <Head title={c.calculator} label={exam.label}>
          {c.calculatorIntro}
        </Head>
        <p>{c.scoreNotice}</p>
        <div>
          <Action href="/simulacros">{c.start}</Action>
        </div>
      </div>
      <ExamCalculator copy={exam} />
    </Section>
  );
}
