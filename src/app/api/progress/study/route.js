import { endpoint } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { saveStudy } from "@/lib/learning/study";
export const POST = endpoint(({ user, body }) => saveStudy(requireUser(user), body), {
  group: "study",
  limit: 80,
});
