export const consentKey = "politest_consent";
export function preferenceChoice() {
  try {
    const entry = document.cookie.split("; ").find((x) => x.startsWith(consentKey + "="));
    const value = entry?.slice(consentKey.length + 1);
    return value === "allow" || value === "essential" ? value : null;
  } catch {
    return null;
  }
}
export function readPreference(name) {
  try {
    if (preferenceChoice() === "allow") return localStorage.getItem("politest:" + name);
  } catch {}
  return null;
}
export function savePreference(name, value) {
  try {
    if (preferenceChoice() === "allow") localStorage.setItem("politest:" + name, value);
  } catch {}
}
export const campaignKey = "politest_campaign";
export function campaignAllowed() {
  return (
    preferenceChoice() === "allow" && document.cookie.split("; ").includes(campaignKey + "=allow")
  );
}
export function choosePreferences(allow, measure = false) {
  try {
    const record = allow && measure;
    if (typeof window !== "undefined") {
      document.cookie =
        campaignKey +
        "=" +
        (record ? "allow" : "") +
        "; Path=/; Max-Age=" +
        (record ? 15552000 : 0) +
        "; SameSite=Lax" +
        (location.protocol === "https:" ? "; Secure" : "");
      if (!record) localStorage.removeItem("politest:campaign");
    }
    document.cookie =
      consentKey +
      "=" +
      (allow ? "allow" : "essential") +
      "; Path=/; Max-Age=15552000; SameSite=Lax" +
      (location.protocol === "https:" ? "; Secure" : "");
    if (allow) {
      savePreference("theme", document.documentElement.dataset.theme || "light");
      window.dispatchEvent(new Event("politest:consent"));
    } else {
      localStorage.removeItem("politest:campaign");
      localStorage.removeItem("politest:lang");
      localStorage.removeItem("politest:theme");
    }
  } catch {}
}
