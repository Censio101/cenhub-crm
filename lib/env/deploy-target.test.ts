import { afterEach, describe, expect, it } from "vitest"

import { shouldBlockOutboundEmail } from "@/lib/env/deploy-target"

describe("shouldBlockOutboundEmail", () => {
  const keys = [
    "CRM_BLOCK_OUTBOUND_EMAIL",
    "CRM_APP_ENV",
    "VERCEL_ENV",
    "NODE_ENV",
    "NEXT_PUBLIC_SUPABASE_URL",
  ] as const
  const env = process.env as Record<string, string | undefined>
  const snapshot: Partial<Record<(typeof keys)[number], string | undefined>> = {}

  function setEnv(key: (typeof keys)[number], value: string | undefined) {
    if (value === undefined) delete env[key]
    else env[key] = value
  }

  function saveEnv() {
    for (const key of keys) snapshot[key] = env[key]
  }

  function asProduction() {
    saveEnv()
    setEnv("CRM_BLOCK_OUTBOUND_EMAIL", undefined)
    setEnv("CRM_APP_ENV", undefined)
    setEnv("NEXT_PUBLIC_SUPABASE_URL", undefined)
    setEnv("NODE_ENV", "production")
    setEnv("VERCEL_ENV", "production")
  }

  afterEach(() => {
    for (const key of keys) setEnv(key, snapshot[key])
  })

  it("allows only the live Vercel production app", () => {
    asProduction()
    expect(shouldBlockOutboundEmail()).toBe(false)
  })

  it("blocks local development, staging, preview, and a staging database", () => {
    asProduction()
    setEnv("CRM_APP_ENV", "development")
    expect(shouldBlockOutboundEmail()).toBe(true)

    setEnv("CRM_APP_ENV", undefined)
    setEnv("CRM_APP_ENV", "staging")
    expect(shouldBlockOutboundEmail()).toBe(true)

    setEnv("CRM_APP_ENV", undefined)
    setEnv("VERCEL_ENV", "preview")
    expect(shouldBlockOutboundEmail()).toBe(true)

    setEnv("VERCEL_ENV", "production")
    setEnv("NODE_ENV", "development")
    expect(shouldBlockOutboundEmail()).toBe(true)

    setEnv("NODE_ENV", "production")
    setEnv("NEXT_PUBLIC_SUPABASE_URL", "https://jyqujippulfaixfawuuc.supabase.co")
    expect(shouldBlockOutboundEmail()).toBe(true)

    setEnv("NEXT_PUBLIC_SUPABASE_URL", undefined)
    setEnv("VERCEL_ENV", undefined)
    expect(shouldBlockOutboundEmail()).toBe(true)
  })

  it("blocks when CRM_BLOCK_OUTBOUND_EMAIL=1", () => {
    asProduction()
    setEnv("CRM_BLOCK_OUTBOUND_EMAIL", "1")
    expect(shouldBlockOutboundEmail()).toBe(true)
  })
})