// Shared by the confirmation dialog and the server-side authorization boundary.
export function requiresConfirmation(path, action) {
  switch (path) {
    case "admin/role":
    case "admin/tier":
    case "admin/site":
    case "admin/backup":
    case "admin/export":
    case "admin/commit":
    case "admin/blog":
    case "auth/passkey-register":
    case "auth/passkey-remove":
      return true;
    case "admin/workflow":
      return action === "publish" || action === "undo";
    case "admin/marketing":
      return [
        "instagram",
        "outreach",
        "approve",
        "posted",
        "preferences",
        "toggle",
        "pause",
      ].includes(action);
    default:
      return false;
  }
}
