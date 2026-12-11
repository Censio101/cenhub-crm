import { describe, expect, it } from "vitest"

import {
  DEFAULT_INVITE_LIFETIME_DAYS,
  DEFAULT_INVITE_REMINDER_DAYS,
  DEFAULT_LOGIN_REMINDER_DAYS,
  toAccessReminderPolicy,
} from "@/lib/admin/access-reminder-settings"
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

const NOW = new Date("2026-06-10T12:00:00.000Z")
const MS_PER_DAY = 24 * 60 * 60 * 1000

function hoursBefore(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString()
}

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
    expect(isInviteExpired({ invite_redeem_token_hash: "abc" }, NOW)).toBe(false)
  })

  it("expires when invite_expires_at has passed", () => {
    const metadata = inviteIssuedMetadata({}, "hash", DEFAULT_INVITE_LIFETIME_DAYS, NOW)
    const sent = Date.parse(metadata.invite_sent_at as string)
    const lifetimeMs = DEFAULT_INVITE_LIFETIME_DAYS * MS_PER_DAY
    expect(isInviteExpired(metadata, new Date(sent + lifetimeMs - 1))).toBe(false)
    expect(isInviteExpired(metadata, new Date(sent + lifetimeMs))).toBe(true)
  })
})

describe("isInviteReminderDue", () => {
  const policy = defaultAccessReminderPolicyForTests(NOW)

  it("is due after invite reminder days, and not after expiry", () => {
    const sentAt = hoursBefore(policy.inviteReminderAfterMs)
    const expiresAt = new Date(NOW.getTime() + MS_PER_DAY).toISOString()
    const open = view({
      createdAt: sentAt,
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: sentAt,
        invite_expires_at: expiresAt,
      },
    })
    expect(isInviteReminderDue(open, policy, NOW)).toBe(true)

    const tooSoon = view({
      createdAt: sentAt,
      metadata: {
        ...open.metadata,
        invite_sent_at: hoursBefore(policy.inviteReminderAfterMs - 60_000),
      },
    })
    expect(isInviteReminderDue(tooSoon, policy, NOW)).toBe(false)

    const expired = view({
      createdAt: sentAt,
      metadata: {
        ...open.metadata,
        invite_expires_at: hoursBefore(1),
      },
    })
    expect(isInviteReminderDue(expired, policy, NOW)).toBe(false)
  })

  it("sends only once and respects workspace disabled + grandfathering", () => {
    const sentAt = hoursBefore(policy.inviteReminderAfterMs)
    const due = view({
      createdAt: sentAt,
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: sentAt,
        invite_expires_at: new Date(NOW.getTime() + MS_PER_DAY).toISOString(),
      },
    })
    const alreadySent = view({
      ...due,
      metadata: {
        ...due.metadata,
        invite_reminder_sent_at: hoursBefore(60_000),
      },
    })
    expect(isInviteReminderDue(alreadySent, policy, NOW)).toBe(false)

    const disabledPolicy = { ...policy, enabled: false }
    expect(isInviteReminderDue(due, disabledPolicy, NOW)).toBe(false)

    const strictPolicy = policyWithCutoff(new Date("2026-06-09T00:00:00.000Z"))
    const grandfathered = view({
      createdAt: "2020-01-01T00:00:00.000Z",
      metadata: {
        invite_redeem_token_hash: "hash",
        invite_sent_at: "2020-01-01T00:00:00.000Z",
        invite_expires_at: new Date(NOW.getTime() + MS_PER_DAY).toISOString(),
      },
    })
    expect(isInviteReminderDue(grandfathered, strictPolicy, NOW)).toBe(false)
  })
})

describe("isLoginReminderDue", () => {
  const policy = defaultAccessReminderPolicyForTests(NOW)

  it("is due after login reminder days if they never signed in", () => {
    const issuedAt = hoursBefore(policy.loginReminderAfterMs)
    const due = view({
      createdAt: issuedAt,
      metadata: { credentials_issued_at: issuedAt },
    })
    expect(isLoginReminderDue(due, policy, NOW)).toBe(true)

    const early = view({
      createdAt: issuedAt,
      metadata: { credentials_issued_at: hoursBefore(policy.loginReminderAfterMs - 60_000) },
    })
    expect(isLoginReminderDue(early, policy, NOW)).toBe(false)

    const signedIn = view({
      ...due,
      lastSignInAt: hoursBefore(60_000),
    })
    expect(isLoginReminderDue(signedIn, policy, NOW)).toBe(false)
  })

  it("skips without credentials, second send, disabled workspace, and grandfathered users", () => {
    expect(isLoginReminderDue(view(), policy, NOW)).toBe(false)

    const issuedAt = hoursBefore(policy.loginReminderAfterMs)
    const alreadySent = view({
      createdAt: issuedAt,
      metadata: {
        credentials_issued_at: issuedAt,
        login_reminder_sent_at: hoursBefore(60_000),
      },
    })
    expect(isLoginReminderDue(alreadySent, policy, NOW)).toBe(false)

    const disabledPolicy = { ...policy, enabled: false }
    const due = view({
      createdAt: issuedAt,
      metadata: { credentials_issued_at: issuedAt },
    })
    expect(isLoginReminderDue(due, disabledPolicy, NOW)).toBe(false)

    const strictPolicy = policyWithCutoff(new Date("2026-06-09T00:00:00.000Z"))
    expect(isLoginReminderDue(due, strictPolicy, NOW)).toBe(false)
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
      NOW
    )
    expect(metadata.credentials_issued_at).toBe(NOW.toISOString())
    expect(metadata.password_setup_complete).toBe(true)
    expect(metadata.invite_redeem_token_hash).toBeNull()
    expect(metadata.login_reminder_sent_at).toBeNull()
  })

  it("opens an invite window from lifetime days and clears a previous reminder", () => {
    const metadata = inviteIssuedMetadata(
      { invite_reminder_sent_at: "2026-06-01T00:00:00.000Z" },
      "new-hash",
      DEFAULT_INVITE_LIFETIME_DAYS,
      NOW
    )
    expect(metadata.invite_redeem_token_hash).toBe("new-hash")
    expect(metadata.invite_sent_at).toBe(NOW.toISOString())
    expect(metadata.invite_expires_at).toBe(
      new Date(NOW.getTime() + DEFAULT_INVITE_LIFETIME_DAYS * MS_PER_DAY).toISOString()
    )
    expect(metadata.invite_reminder_sent_at).toBeNull()
  })
})