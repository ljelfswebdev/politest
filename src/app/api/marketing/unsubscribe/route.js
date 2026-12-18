import { endpoint } from "@/lib/api";
import { unsubscribe } from "@/lib/marketing/reminders";
export const POST = endpoint(async ({ body }) => ({ ok: await unsubscribe(body.token) }), {
  anonymous: true,
  limit: 12,
  size: 500,
  group: "unsubscribe",
});
