import { describe, expect, it } from "vitest"

import {
  DEFAULT_INVITE_LIFETIME_DAYS,
  DEFAULT_INVITE_REMINDER_DAYS,
  DEFAULT_LOGIN_REMINDER_DAYS,
  toAccessReminderPolicy,
} from "@/lib/admin/access-reminder-settings"
import { businessMorning, copenhagenAt } from "@/lib/auth/danish-business-time"
import {
  credentialsIssuedMetadata,
  defaultAccessReminderPolicyForTests,
  inviteIssuedMetadata,
  isInviteExpired,
  isInviteReminderDue,
  isLoginReminderDue,
  isUserEligibleForAccessReminders,
  type AccessReminderView,
} from "@/lib/auth/access-reminders"

const FRIDAY_AFTERNOON = copenhagenAt(2026, 6, 5, 15)
const MONDAY_MORNING = copenhagenAt(2026, 6, 8, 8)
const TUESDAY_MORNING = copenhagenAt(2026, 6, 9, 8)
const SATURDAY_MORNING = copenhagenAt(2026, 6, 6, 8)

function view(patch: Partial<AccessReminderView> = {}): AccessReminderView {
  return {
    createdAt: null,
    lastSignInAt: null,
    metadata: {},
    ...patch,
  }
}

function policyWithCutoff(cutoff: Date, enabled = true) {
  return toAccessReminderPolicy({
    enabled,
    loginReminderDays: DEFAULT_LOGIN_REMINDER_DAYS,
    inviteReminderDays: DEFAULT_INVITE_REMINDER_DAYS,
    inviteLifetimeDays: DEFAULT_INVITE_LIFETIME_DAYS,
    eligibleAfter: cutoff.toISOString(),
  })
}

describe("isUserEligibleForAccessReminders", () => {
  const cutoff = new Date("2026-06-01T00:00:00.000Z")
  const policy = policyWithCutoff(cutoff)

  it("includes users created on or after the grandfather date", () => {
    expect(
      isUserEligibleForAccessReminders(
        view({ createdAt: "2026-06-01T00:00:00.000Z" }),
        policy
      )
    ).toBe(true)
    expect(
      isUserEligibleForAccessReminders(
        view({ createdAt: "2026-05-31T23:59:59.000Z" }),
        policy
      )
    ).toBe(false)
  })

  it("includes re-issued credentials or invites after the cutoff", () => {
    expect(
      isUserEligibleForAccessReminders(
        view({ metadata: { credentials_issued_at: "2026-06-02T00:00:00.000Z" } }),
        policy
      )
    ).toBe(true)
    expect(
      isUserEligibleForAccessReminders(
        view({ metadata: { invite_sent_at: "2026-06-02T00:00:00.000Z" } }),
        policy
      )
    ).toBe(true)
  })
})

describe("isInviteExpired", () => {
  it("leaves older invites without an expiry time open", () => {
    expect(isInviteExpired({ invite_redeem_token_hash: "abc" }, MONDAY_MORNING)).toBe(false)
  })

  it("expires at 08:00 Copenhagen on the lifetime weekday", () => {
    const metadata = inviteIssuedMetadata({}, "hash", DEFAULT_INVITE_LIFETIME_DAYS, FRIDAY_AFTERNOON)
    const expiresAt = Date.parse(metadata.invite_expires_at as string)
    expect(metadata.invite_expires_at).toBe(
      businessMorning(FRIDAY_AFTERNOON, DEFAULT_INVITE_LIFETIME_DAYS).toISOString()
    )
    expect(isInviteExpired(metadata, new Date(expiresAt - 1))).toBe(false)
    expect(isInviteExpired(metadata, new Date(expiresAt))).toBe(true)
  })
})

describe("isInviteReminderDue", () => {
  const policy = defaultAccessReminderPolicyForTests(MONDAY_MORNING)

  it("is due at 08:00 on the reminder weekday, and not on Saturday or after expiry", () => {
    const open = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: FRIDAY_AFTERNOON.toISOString(),
        invite_expires_at: TUESDAY_MORNING.toISOString(),
      },
    })
    expect(isInviteReminderDue(open, policy, MONDAY_MORNING)).toBe(true)
    expect(isInviteReminderDue(open, policy, SATURDAY_MORNING)).toBe(false)
    expect(isInviteReminderDue(open, policy, copenhagenAt(2026, 6, 8, 7))).toBe(false)

    const expired = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: {
        ...open.metadata,
        invite_expires_at: MONDAY_MORNING.toISOString(),
      },
    })
    expect(isInviteReminderDue(expired, policy, MONDAY_MORNING)).toBe(false)
  })

  it("sends only once and respects workspace disabled + grandfathering", () => {
    const due = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: FRIDAY_AFTERNOON.toISOString(),
        invite_expires_at: TUESDAY_MORNING.toISOString(),
      },
    })
    const alreadySent = view({
      ...due,
      metadata: {
        ...due.metadata,
        invite_reminder_sent_at: MONDAY_MORNING.toISOString(),
      },
    })
    expect(isInviteReminderDue(alreadySent, policy, MONDAY_MORNING)).toBe(false)

    const disabledPolicy = { ...policy, enabled: false }
    expect(isInviteReminderDue(due, disabledPolicy, MONDAY_MORNING)).toBe(false)

    const strictPolicy = policyWithCutoff(new Date("2026-06-09T00:00:00.000Z"))
    const grandfathered = view({
      createdAt: "2020-01-01T00:00:00.000Z",
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: "2020-01-01T00:00:00.000Z",
        invite_expires_at: TUESDAY_MORNING.toISOString(),
      },
    })
    expect(isInviteReminderDue(grandfathered, strictPolicy, MONDAY_MORNING)).toBe(false)
  })
})

describe("isLoginReminderDue", () => {
  const policy = defaultAccessReminderPolicyForTests(TUESDAY_MORNING)

  it("is due at 08:00 on the second weekday, not the morning before and not if they signed in", () => {
    const due = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: { credentials_issued_at: FRIDAY_AFTERNOON.toISOString() },
    })
    expect(isLoginReminderDue(due, policy, TUESDAY_MORNING)).toBe(true)
    expect(isLoginReminderDue(due, policy, MONDAY_MORNING)).toBe(false)
    expect(isLoginReminderDue(due, policy, SATURDAY_MORNING)).toBe(false)
    expect(isLoginReminderDue(due, policy, copenhagenAt(2026, 6, 13, 8))).toBe(false)

    const weekendIssue = view({
      createdAt: SATURDAY_MORNING.toISOString(),
      metadata: { credentials_issued_at: SATURDAY_MORNING.toISOString() },
    })
    const oneWeekday = { ...policy, loginReminderDays: 1 }
    expect(isLoginReminderDue(weekendIssue, oneWeekday, MONDAY_MORNING)).toBe(false)
    expect(isLoginReminderDue(weekendIssue, oneWeekday, TUESDAY_MORNING)).toBe(true)

    const signedIn = view({
      ...due,
      lastSignInAt: MONDAY_MORNING.toISOString(),
    })
    expect(isLoginReminderDue(signedIn, policy, TUESDAY_MORNING)).toBe(false)
  })

  it("skips without credentials, a second send, a disabled workspace, and grandfathered users", () => {
    expect(isLoginReminderDue(view(), policy, TUESDAY_MORNING)).toBe(false)

    const alreadySent = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: {
        credentials_issued_at: FRIDAY_AFTERNOON.toISOString(),
        login_reminder_sent_at: TUESDAY_MORNING.toISOString(),
      },
    })
    expect(isLoginReminderDue(alreadySent, policy, TUESDAY_MORNING)).toBe(false)

    const disabledPolicy = { ...policy, enabled: false }
    const due = view({
      createdAt: FRIDAY_AFTERNOON.toISOString(),
      metadata: { credentials_issued_at: FRIDAY_AFTERNOON.toISOString() },
    })
    expect(isLoginReminderDue(due, disabledPolicy, TUESDAY_MORNING)).toBe(false)

    const strictPolicy = policyWithCutoff(new Date("2026-06-09T00:00:00.000Z"))
    expect(isLoginReminderDue(due, strictPolicy, TUESDAY_MORNING)).toBe(false)
  })
})

describe("metadata helpers", () => {
  it("starts a fresh login clock and drops an open invite when a password is set", () => {
    const metadata = credentialsIssuedMetadata(
      {
        invite_redeem_token_hash: "hash",
        invite_sent_at: "2026-06-01T00:00:00.000Z",
        login_reminder_sent_at: "2026-06-02T00:00:00.000Z",
      },
      FRIDAY_AFTERNOON
    )
    expect(metadata.credentials_issued_at).toBe(FRIDAY_AFTERNOON.toISOString())
    expect(metadata.password_setup_complete).toBe(true)
    expect(metadata.invite_redeem_token_hash).toBeNull()
    expect(metadata.login_reminder_sent_at).toBeNull()
  })

  it("expires the invite on the lifetime weekday morning and clears a previous reminder", () => {
    const metadata = inviteIssuedMetadata(
      { invite_reminder_sent_at: "2026-06-01T00:00:00.000Z" },
      "new-hash",
      DEFAULT_INVITE_LIFETIME_DAYS,
      FRIDAY_AFTERNOON
    )
    expect(metadata.invite_redeem_token_hash).toBe("new-hash")
    expect(metadata.invite_sent_at).toBe(FRIDAY_AFTERNOON.toISOString())
    expect(metadata.invite_expires_at).toBe(TUESDAY_MORNING.toISOString())
    expect(metadata.invite_reminder_sent_at).toBeNull()
  })
})