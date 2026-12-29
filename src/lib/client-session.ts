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
