const STAGING_SUPABASE_REF = "jyqujippulfaixfawuuc"

/**
 * Live client email goes out only from the Vercel production app.
 * Local and staging use a copy of client data, so every Mailgun send stays off there.
 */
export function shouldBlockOutboundEmail(): boolean {
  return process.env.CRM_BLOCK_OUTBOUND_EMAIL === "1" || !isLiveProductionApp()
}

/** True only for the Vercel production app on the production database. */
export function isLiveProductionApp(): boolean {
  const appEnv = (process.env.CRM_APP_ENV ?? "").trim().toLowerCase()
  if (appEnv === "staging" || appEnv === "development" || appEnv === "local") return false

  const vercelEnv = (process.env.VERCEL_ENV ?? "").trim().toLowerCase()
  if (vercelEnv === "preview" || vercelEnv === "development") return false

  if (process.env.NODE_ENV !== "production") return false

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""
  if (supabaseUrl.includes(STAGING_SUPABASE_REF)) return false

  return vercelEnv === "production"
}

export function isNonProductionDeploy(): boolean {
  return process.env.CRM_APP_ENV === "staging" || process.env.VERCEL_ENV === "preview"
}