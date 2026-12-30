import { enqueue } from "../jobs.mjs";

export const config = { schedule: "15 7 * * *" };

export default async function marketing(request, context) {
  await enqueue("marketing", context);
}
