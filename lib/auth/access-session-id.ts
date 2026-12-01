/** Session id from a Supabase access token. The token is already verified by getUser(). */
export function sessionIdFromAccessToken(token: string | null | undefined): string | null {
  if (!token) return null
  const part = token.split(".")[1]
  if (!part) return null
  try {
    const payload = JSON.parse(decodeBase64Url(part)) as { session_id?: unknown }
    return typeof payload.session_id === "string" && payload.session_id.length > 0
      ? payload.session_id
      : null
  } catch {
    return null
  }
}

function decodeBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/")
  const pad = padded + "=".repeat((4 - (padded.length % 4)) % 4)
  if (typeof atob === "function") return atob(pad)
  return Buffer.from(pad, "base64").toString("utf8")
}
