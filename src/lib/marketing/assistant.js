import { check, reserve, settle, line } from "./control.js";

// Assistant requests contain only an editorial brief. Never pass the question bank,
// answers, account records, contact data or a lead to the drafting provider.
export async function suggest(brief, env, now, send = fetch) {
  const { kind, design, level, topic } = brief;
  const fields = ["title", "summary", "body"];
  if (kind === "social") {
    fields.push("card", "answer", "explanation", "altText");
    if (design !== "post") fields.push("a", "b", "c", "d");
  }
  const data = {
    model: "gpt-5.4-mini-2026-03-17",
    store: false,
    max_output_tokens: 1400,
    instructions:
      "Redacta en español un borrador de " +
      kind +
      " para opositores de inglés de la Guardia Civil en España. Nivel " +
      level +
      ". No inventes fuentes ni datos de convocatorias. Título de 90 caracteres como máximo. Escribe solo el resumen interno summary en inglés. Sin HTML. " +
      (kind === "social"
        ? "Formato " +
          design +
          ". Un ejemplo de inglés original en card de hasta 120 caracteres, una respuesta exacta answer, explicación española de hasta 150 caracteres y texto alternativo en español. " +
          (design !== "post"
            ? "Incluye cuatro opciones breves distintas en a, b, c, d. Solo una es correcta y coincide literalmente con answer."
            : "La respuesta corrige la frase.")
        : "Incluye un contraste y un ejemplo de uso. No incluyas enlaces ni una firma."),
    input: line(topic, 120, true),
    text: {
      format: {
        name: "politest_draft",
        type: "json_schema",
        strict: true,
        schema: {
          type: "object",
          required: fields,
          additionalProperties: false,
          properties: Object.fromEntries(fields.map((k) => [k, { type: "string" }])),
        },
      },
    },
  };
  const hold = await reserve(kind, env, now);
  // Leave the full reservation in force if the response is lost or not metered.
  const response = await send("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: AbortSignal.timeout(35000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + env.POLITEST_MARKETING_OPENAI_KEY,
    },
    body: JSON.stringify(data),
  });
  check(response.ok, "No se ha podido generar el borrador.", 503);
  const result = await response.json();
  const usage = result.usage;
  check(
    [usage?.input_tokens, usage?.output_tokens].every((x) => Number.isSafeInteger(x) && x >= 0),
  );
  await settle(hold, Math.ceil(usage.input_tokens * 0.75 + usage.output_tokens * 4.5), env);
  const part = result.output?.flatMap((i) => i.content || []).find((p) => p.type === "output_text");
  check(part?.text, "No hay texto para revisar.", 422);
  const draft = JSON.parse(part.text);
  return {
    ...draft,
    options: draft.a ? [draft.a, draft.b, draft.c, draft.d] : [],
    design,
    kind,
    link: "/diagnostico",
  };
}
