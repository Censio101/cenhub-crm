import type { AccessReminderPolicy } from "@/lib/admin/access-reminder-settings"
import { businessMorning, isBusinessMorningReached } from "@/lib/auth/danish-business-time"
import {
  DEFAULT_INVITE_LIFETIME_DAYS,
  DEFAULT_INVITE_REMINDER_DAYS,
  DEFAULT_LOGIN_REMINDER_DAYS,
  toAccessReminderPolicy,
} from "@/lib/admin/access-reminder-settings"

/** @deprecated use workspace policy */
export const INVITE_LIFETIME_MS = DEFAULT_INVITE_LIFETIME_DAYS * 24 * 60 * 60 * 1000
/** @deprecated use workspace policy */
export const INVITE_REMINDER_AFTER_MS = DEFAULT_INVITE_REMINDER_DAYS * 24 * 60 * 60 * 1000
/** @deprecated use workspace policy */
export const LOGIN_REMINDER_AFTER_MS = DEFAULT_LOGIN_REMINDER_DAYS * 24 * 60 * 60 * 1000

export type AccessReminderView = {
  createdAt: string | null
  lastSignInAt: string | null
  metadata: Record<string, unknown>
}

function timestamp(value: unknown): number | null {
  if (typeof value !== "string" || value.trim() === "") return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

function hasSignedIn(value: string | null): boolean {
  return typeof value === "string" && value.trim() !== ""
}

/** User is in scope for automatic reminders (created or re-issued after go-live). */
export function isUserEligibleForAccessReminders(
  user: AccessReminderView,
  policy: AccessReminderPolicy
): boolean {
  const cutoff = policy.eligibleAfterMs
  if (!Number.isFinite(cutoff)) return false

  const createdAt = timestamp(user.createdAt)
  if (createdAt !== null && createdAt >= cutoff) return true

  const issuedAt = timestamp(user.metadata.credentials_issued_at)
  if (issuedAt !== null && issuedAt >= cutoff) return true

  const inviteSentAt = timestamp(user.metadata.invite_sent_at)
  if (inviteSentAt !== null && inviteSentAt >= cutoff) return true

  return false
}

/** Missing `invite_expires_at` means an older invite, which stays valid until it is used. */
export function isInviteExpired(
  metadata: Record<string, unknown> | null | undefined,
  now: Date = new Date()
): boolean {
  const expiresAt = timestamp(metadata?.invite_expires_at)
  if (expiresAt === null) return false
  return expiresAt <= now.getTime()
}

export function isLoginReminderDue(
  user: AccessReminderView,
  policy: AccessReminderPolicy,
  now: Date = new Date()
): boolean {
  if (!policy.enabled) return false
  if (!isUserEligibleForAccessReminders(user, policy)) return false
  if (hasSignedIn(user.lastSignInAt)) return false
  if (timestamp(user.metadata.login_reminder_sent_at) !== null) return false
  const issuedAt = timestamp(user.metadata.credentials_issued_at)
  if (issuedAt === null) return false
  const morning = businessMorning(new Date(issuedAt), policy.loginReminderDays)
  return isBusinessMorningReached(now, morning)
}

export function isInviteReminderDue(
  user: AccessReminderView,
  policy: AccessReminderPolicy,
  now: Date = new Date()
): boolean {
  if (!policy.enabled) return false
  if (!isUserEligibleForAccessReminders(user, policy)) return false
  const hash = user.metadata.invite_redeem_token_hash
  if (typeof hash !== "string" || hash.trim() === "") return false
  if (timestamp(user.metadata.invite_reminder_sent_at) !== null) return false
  const sentAt = timestamp(user.metadata.invite_sent_at)
  const expiresAt = timestamp(user.metadata.invite_expires_at)
  if (sentAt === null || expiresAt === null) return false
  if (now.getTime() >= expiresAt) return false
  const morning = businessMorning(new Date(sentAt), policy.inviteReminderDays)
  return isBusinessMorningReached(now, morning)
}

export function credentialsIssuedMetadata(
  existing: Record<string, unknown> | null | undefined,
  now: Date = new Date()
): Record<string, unknown> {
  return {
    ...(existing ?? {}),
    password_setup_complete: true,
    credentials_issued_at: now.toISOString(),
    login_reminder_sent_at: null,
    invite_redeem_token_hash: null,
    invite_sent_at: null,
    invite_expires_at: null,
    invite_reminder_sent_at: null,
  }
}

export function inviteIssuedMetadata(
  existing: Record<string, unknown> | null | undefined,
  hash: string,
  inviteLifetimeDays: number,
  now: Date = new Date()
): Record<string, unknown> {
  return {
    ...(existing ?? {}),
    invite_redeem_token_hash: hash,
    invite_sent_at: now.toISOString(),
    invite_expires_at: businessMorning(now, inviteLifetimeDays).toISOString(),
    invite_reminder_sent_at: null,
  }
}

export function defaultAccessReminderPolicyForTests(now: Date = new Date()): AccessReminderPolicy {
  return toAccessReminderPolicy({
    enabled: true,
    loginReminderDays: DEFAULT_LOGIN_REMINDER_DAYS,
    inviteReminderDays: DEFAULT_INVITE_REMINDER_DAYS,
    inviteLifetimeDays: DEFAULT_INVITE_LIFETIME_DAYS,
    eligibleAfter: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
  })
}