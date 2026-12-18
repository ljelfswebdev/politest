import { endpoint } from "@/lib/api";
import { signal } from "@/lib/marketing/events";
import { campaignKey, consentKey } from "@/lib/preferences";
export const POST = endpoint(
  ({ request, body }) =>
    request.cookies?.get(consentKey)?.value === "allow" &&
    request.cookies?.get(campaignKey)?.value === "allow"
      ? signal(body)
      : { recorded: false },
  { anonymous: true, limit: 18, size: 550, group: "campaign" },
);
