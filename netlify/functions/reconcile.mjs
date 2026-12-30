import { enqueue } from "../jobs.mjs";

export const config = { schedule: "20 5 * * *" };

export default async function reconcile(request, context) {
  await enqueue("billing", context);
}
