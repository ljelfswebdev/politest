import { endpoint } from "@/lib/api";
import { siteFields } from "@/lib/admin/site";
import { markSheet } from "@/lib/learning/exam";
import { RequestError } from "@/lib/request-error";
export const POST = endpoint(
  async ({ body }) => {
    const { keyPdf, model, answers } = body;
    const row = (await siteFields()).answerKeys?.find((r) => r.keyPdf === keyPdf);
    const result = markSheet(
      model === "A" ? row?.modelA : model === "B" ? row?.modelB : null,
      answers,
    );
    if (!result) throw new RequestError("Comprueba el modelo y las respuestas.", 422);
    return result;
  },
  { group: "archive", anonymous: true, limit: 20 },
);
