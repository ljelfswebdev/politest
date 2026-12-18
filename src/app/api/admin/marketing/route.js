import { endpoint } from "@/lib/api";
import { command } from "@/lib/marketing/service";
export const POST = endpoint(({ user, body }) => command(user, body), {
  size: 22000,
  group: "marketing",
  limit: 30,
});
