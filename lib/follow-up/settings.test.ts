import { describe, expect, it } from "vitest"

import { DEFAULT_LIMITS } from "@/lib/follow-up/rules"
import {
  clientFollowUp,
  parseFollowUpSettingsInput,
  parseStoredLimits,
  splitRecipients,
} from "@/lib/follow-up/settings"

const valid = {
  showTimeInStatus: true,
  showFollowUpPage: true,
  reminderEnabled: true,
  reminderRecipients: ["Owner@Example.com"],
  reminderHour: 8,
  limits: { ...DEFAULT_LIMITS, calls: null },
}

describe("parseFollowUpSettingsInput", () => {
  it("accepts valid settings, with an empty limit meaning never", () => {
    const parsed = parseFollowUpSettingsInput(valid)
    expect(parsed).toMatchObject({ ok: true, value: { reminderRecipients: ["owner@example.com"] } })
    expect(parsed.ok && parsed.value.limits.calls).toBeNull()
  })

  it.each([
    ["a limit of zero", { limits: { ...DEFAULT_LIMITS, calls: 0 } }, "invalid_limit"],
    ["a part of an hour", { limits: { ...DEFAULT_LIMITS, calls: 1.5 } }, "invalid_limit"],
    ["a missing limit", { limits: { calls: 5 } }, "invalid_limit"],
    ["an hour out of range", { reminderHour: 24 }, "invalid_settings"],
    ["a bad address", { reminderRecipients: ["ok@example.com", "nope"] }, "invalid_recipients"],
    ["reminders to no one", { reminderRecipients: [] }, "invalid_recipients"],
  ])("refuses %s", (_name, change, error) => {
    expect(parseFollowUpSettingsInput({ ...valid, ...change })).toEqual({ ok: false, error })
  })

  it("keeps the reminder choice without an address while the main switch is off", () => {
    expect(
      parseFollowUpSettingsInput({ ...valid, showTimeInStatus: false, reminderRecipients: [] }).ok
    ).toBe(true)
  })
})

describe("stored settings", () => {
  it("fills in defaults for missing or damaged limits", () => {
    expect(parseStoredLimits(null)).toEqual(DEFAULT_LIMITS)
    expect(parseStoredLimits({ calls: null, proposal_sent: "x", waiting_on_client: 10 })).toEqual({
      ...DEFAULT_LIMITS,
      calls: null,
      waiting_on_client: 10,
    })
  })

  it("gives the client nothing while the main switch is off", () => {
    const settings = { ...valid, countingFrom: null }
    expect(clientFollowUp({ ...settings, showTimeInStatus: false })).toBeNull()
    expect(clientFollowUp(settings)?.showPage).toBe(true)
  })

  it("splits typed addresses and drops repeats", () => {
    expect(splitRecipients("A@x.dk, b@x.dk;\na@x.dk ")).toEqual(["a@x.dk", "b@x.dk"])
  })
})
