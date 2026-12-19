import { endpoint } from "@/lib/api";
import { command } from "@/lib/marketing/service";
export const maxDuration = 120;
export const POST = endpoint(({ user, body }) => command(user, body), {
  size: 22000,
  admin: true,
  group: "marketing",
  limit: 30,
});
