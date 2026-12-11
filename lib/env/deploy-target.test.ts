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
  const snapshot: Partial<Record<(typeof keys)[number], string | undefined>> = {}

  function saveEnv() {
    for (const key of keys) snapshot[key] = process.env[key]
  }

  function asProduction() {
    saveEnv()
    delete process.env.CRM_BLOCK_OUTBOUND_EMAIL
    delete process.env.CRM_APP_ENV
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    process.env.NODE_ENV = "production"
    process.env.VERCEL_ENV = "production"
  }

  afterEach(() => {
    for (const key of keys) {
      const value = snapshot[key]
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  it("allows only the live Vercel production app", () => {
    asProduction()
    expect(shouldBlockOutboundEmail()).toBe(false)
  })

  it("blocks local development, staging, preview, and a staging database", () => {
    asProduction()
    process.env.CRM_APP_ENV = "development"
    expect(shouldBlockOutboundEmail()).toBe(true)

    delete process.env.CRM_APP_ENV
    process.env.CRM_APP_ENV = "staging"
    expect(shouldBlockOutboundEmail()).toBe(true)

    delete process.env.CRM_APP_ENV
    process.env.VERCEL_ENV = "preview"
    expect(shouldBlockOutboundEmail()).toBe(true)

    process.env.VERCEL_ENV = "production"
    process.env.NODE_ENV = "development"
    expect(shouldBlockOutboundEmail()).toBe(true)

    process.env.NODE_ENV = "production"
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://jyqujippulfaixfawuuc.supabase.co"
    expect(shouldBlockOutboundEmail()).toBe(true)

    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.VERCEL_ENV
    expect(shouldBlockOutboundEmail()).toBe(true)
  })

  it("blocks when CRM_BLOCK_OUTBOUND_EMAIL=1", () => {
    asProduction()
    process.env.CRM_BLOCK_OUTBOUND_EMAIL = "1"
    expect(shouldBlockOutboundEmail()).toBe(true)
  })
})