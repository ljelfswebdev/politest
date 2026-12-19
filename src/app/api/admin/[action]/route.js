import { validEmail } from "@/lib/auth";
import { getAdminPath } from "@/lib/admin-path";
import { brand } from "@/lib/brand";
import { manageSubmission } from "@/lib/forms";
import { setStudentTier } from "@/lib/admin/students";
import { saveSite, siteDocument } from "@/lib/admin/site";
import { exportContent } from "@/lib/admin/backup";
import { savePost } from "@/lib/blog/posts";
import { endpoint, json } from "@/lib/api";
import { authorize, catalogue, preview, editorial, revision } from "@/lib/admin/catalogue";
import { store, update } from "@/lib/db";
import { RequestError } from "@/lib/request-error";
import { roles, can } from "@/lib/admin/definitions";
export const POST = endpoint(
  async ({ user, body, params: { action } }) => {
    if (action === "export" || action === "backup") return download(user, action, body.id);
    if (action === "lookup") {
      if (!can(user, "support")) authorize(user, "billing");
      const filter = { email: validEmail(body.email) };
      if (!can(user, "settings")) filter.role = "student";
      const [account] = await store().list("users", filter, "created", 1, { _id: 1 });
      return {
        next:
          "/" + getAdminPath() + "/alumnos?cuenta=" + encodeURIComponent(account?._id || "none"),
      };
    }
    if (action === "submission") return manageSubmission(user, body);
    if (action === "site") return saveSite(user, body);
    if (action === "blog") {
      const post = await savePost(user, body);
      return { id: post._id, version: post.v };
    }
    if (action === "preview" || action === "commit") {
      if (action === "commit" && !body.token) throw new RequestError("Primero revisa los cambios.");
      return preview(
        user,
        body.raw,
        body.mode,
        action === "commit" ? body.token : null,
        body.version,
      );
    }
    if (action === "resolve") {
      if (!can(user, "review")) authorize(user, "support");
      if (
        typeof body.id !== "string" ||
        typeof body.decision !== "string" ||
        !["confirmed", "fixed", "held"].includes(body.decision) ||
        typeof body.comment !== "string" ||
        !body.comment.trim() ||
        body.comment.length > 800
      )
        throw new RequestError("Indica la decisión y su motivo.", 422);
      await update("reports", body.id, (r) => ({
        ...r,
        status: body.decision === "held" ? "pending" : "resolved",
        resolver: user._id,
        review: [
          ...(r.review || []),
          {
            actor: user._id,
            at: Date.now(),
            decision: body.decision,
            comment: body.comment.trim(),
          },
        ],
      }));
      return { ok: true };
    }
    if (action === "tier") return setStudentTier(user, body);
    if (action === "role") {
      authorize(user, "settings");
      if (
        typeof body.id !== "string" ||
        !/^[\w-]{1,100}$/.test(body.id) ||
        typeof body.role !== "string" ||
        !Object.hasOwn(roles, body.role) ||
        body.id === user._id ||
        body.role === "admin"
      )
        throw new RequestError("Rol no permitido.");
      await update("users", body.id, (u) => {
        if (!u.active || !u.verifiedAt || u.role === "admin")
          throw new RequestError(
            "Se necesita un correo verificado y una cuenta sin permisos de administración.",
          );
        if (u.role === body.role) return null;
        // A grant belongs to the student role. It must not reappear after a staff assignment.
        delete u.tierOverride;
        delete u.passkeys;
        delete u.reset;
        return { ...u, role: body.role, version: u.version + 1 };
      });
      return { ok: true };
    }
    if (action !== "workflow") throw new RequestError("Operación desconocida.", 404);
    return editorial(user, body);
  },
  { admin: true, group: "admin", limit: 60, size: 7200000 },
);
export const GET = endpoint(
  async ({ user, params }) => {
    if (params.action === "site") {
      authorize(user, "settings");
      const { fields, v } = await siteDocument();
      return { fields, version: v };
    }
    throw new RequestError("Operación desconocida.", 404);
  },
  { admin: true, group: "admin-read", limit: 30 },
);

async function download(user, action, id) {
  if (action === "backup")
    return json(await exportContent(user), 200, {
      "Content-Disposition": `attachment; filename="${brand}-Catalogue.json"`,
    });
  authorize(user, "edit");
  const { items } = await catalogue();
  if (id !== undefined && (typeof id !== "string" || !/^[\w-]+$/.test(id)))
    throw new RequestError("Elige un tema.");
  let pack;
  if (id) {
    if (!Object.hasOwn(items, id)) throw new RequestError("Elige un tema.");
    pack = await revision(items[id].draft.hash);
  } else
    pack = {
      kind: "grammar-bank",
      schemaVersion: 1,
      lessons: await Promise.all(
        Object.values(items)
          .filter((i) => i.draft.kind === "lesson")
          .map((i) => revision(i.draft.hash)),
      ),
    };
  return json(pack, 200, {
    "Content-Disposition": `attachment; filename="${id || "grammar-bank"}.json"`,
  });
}
