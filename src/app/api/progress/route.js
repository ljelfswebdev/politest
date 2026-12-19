import { brand } from "@/lib/brand";
import { endpoint, json } from "@/lib/api";
import { audit, alertOwner } from "@/lib/security-events";
import { rateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { opaqueKey } from "@/lib/request-security";
import { requireUser, requireVerified } from "@/lib/auth";
import { history } from "@/lib/learning/attempts";
import { store } from "@/lib/db";
export const GET = endpoint(async ({ user, request }) => {
  const { name, _id, email, route, bookmarks, examDate } = requireUser(user);
  if (new URL(request.url).searchParams.has("export")) {
    requireVerified(user);
    const rate = await rateLimit({ key: opaqueKey("export", _id), limit: 3, windowMs: 3600000 });
    if (!rate.allowed) return rateLimitResponse(rate);
    await audit("personal_export", user, "requested");
    const all = await store().list("attempts", { owner: _id }, "started", 0, { questions: 0 });
    if (all.length > 5000) await alertOwner("large_export");
    return json(
      {
        name,
        email,
        route,
        bookmarks,
        examDate,
        attempts: all,
        notes: user.studyNotes,
        words: user.words,
        minutes: user.studyMinutes,
        weeklyReviews: user.weeklyReviews,
        reminders: !!user.remindersAt,
      },
      200,
      {
        "Content-Disposition": `attachment; filename="${brand}.json"`,
      },
    );
  }
  return (await history(_id)).map(
    ({ _id, title, started, score, submitted, stage, route, mode }) => ({
      id: _id,
      title,
      started,
      score,
      submitted,
      stage,
      route,
      mode,
    }),
  );
});
