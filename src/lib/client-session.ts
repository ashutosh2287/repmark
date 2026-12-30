export function replaceWorkspaceRoute(path: "/signin" | "/dashboard") {
  window.location.replace(process.env.NEXT_PUBLIC_REPMARK_NATIVE === "1" ? "#" + path : path);
}

export function authReturnUrl() {
  const origin = process.env.NEXT_PUBLIC_REPMARK_NATIVE === "1"
    ? process.env.NEXT_PUBLIC_REPMARK_WEB_ORIGIN
    : window.location.origin;
  return origin + "/signin";
}

// The cookie is only a navigation hint for middleware. Supabase's session
// remains the source of identity and every private API verifies its token.
export function setNavigationHint(active:boolean) {
  const secure=window.location.protocol==="https:"?"; Secure":"";
  document.cookie="aigym_user="+(active?"1":"")+"; path=/; max-age="+(active?"86400":"0")+"; SameSite=Lax"+secure;
  clearLegacyAuthCopies();
}

export function clearLegacyAuthCopies() {
  try {
    localStorage.removeItem("aigym_user");
    localStorage.removeItem("aigym_token");
  } catch { /* The SDK session is independent of these obsolete keys. */ }
}
