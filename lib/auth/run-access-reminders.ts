import type { SupabaseClient, User } from "@supabase/supabase-js"

import { loadAccessReminderPolicy } from "@/lib/admin/access-reminder-settings"
import { shouldBlockOutboundEmail } from "@/lib/env/deploy-target"
import { loadWorkspaceIntegrations } from "@/lib/admin/workspace-integrations"
import {
  isInviteReminderDue,
  isLoginReminderDue,
  type AccessReminderView,
} from "@/lib/auth/access-reminders"
import { isDanishWeekdaySendSlot } from "@/lib/auth/danish-business-time"
import { createInviteRedeemToken } from "@/lib/auth/invite-redeem-token"
import { sendInviteReminderEmail } from "@/lib/email/invite-reminder-email"
import { sendLoginReminderEmail } from "@/lib/email/login-reminder-email"

export type AccessReminderRunResult = {
  mailConfigured: boolean
  remindersEnabled: boolean
  loginSent: number
  inviteSent: number
  errors: number
}

type ProfileReminderRow = {
  id: string
  full_name: string | null
}

function viewOf(user: User): AccessReminderView {
  return {
    createdAt: user.created_at ?? null,
    lastSignInAt: user.last_sign_in_at ?? null,
    metadata: (user.user_metadata ?? {}) as Record<string, unknown>,
  }
}

function metadataOf(user: User): Record<string, unknown> {
  return { ...((user.user_metadata ?? {}) as Record<string, unknown>) }
}

async function listAuthUsers(admin: SupabaseClient): Promise<User[]> {
  const users: User[] = []
  let page = 1
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < 200) break
    page += 1
  }
  return users
}

async function reminderNames(
  admin: SupabaseClient,
  userIds: string[]
): Promise<Map<string, string | null>> {
  const names = new Map<string, string | null>()
  if (userIds.length === 0) return names

  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, full_name")
    .in("id", userIds)
  if (error) throw error

  for (const row of (profiles ?? []) as ProfileReminderRow[]) {
    names.set(row.id, row.full_name)
  }

  return names
}

export async function runAccessReminders(
  admin: SupabaseClient,
  now: Date = new Date()
): Promise<AccessReminderRunResult> {
  const [settings, policy] = await Promise.all([
    loadWorkspaceIntegrations(admin),
    loadAccessReminderPolicy(admin),
  ])
  const result: AccessReminderRunResult = {
    mailConfigured: settings.mailConfigured,
    remindersEnabled: policy.enabled,
    loginSent: 0,
    inviteSent: 0,
    errors: 0,
  }
  if (!settings.mailConfigured || !policy.enabled || shouldBlockOutboundEmail()) return result
  if (!isDanishWeekdaySendSlot(now)) return result

  const users = await listAuthUsers(admin)
  const due = users.filter((user) => {
    const view = viewOf(user)
    return (
      Boolean(user.email) &&
      (isLoginReminderDue(view, policy, now) || isInviteReminderDue(view, policy, now))
    )
  })
  const names = await reminderNames(
    admin,
    due.map((user) => user.id)
  )

  for (const user of due) {
    const email = user.email
    if (!email) continue
    const view = viewOf(user)
    const fullName = names.get(user.id) ?? null

    try {
      if (isLoginReminderDue(view, policy, now)) {
        await sendLoginReminderEmail(settings, { to: email, fullName })
        const metadata = metadataOf(user)
        metadata.login_reminder_sent_at = new Date().toISOString()
        const { error } = await admin.auth.admin.updateUserById(user.id, { user_metadata: metadata })
        if (error) throw error
        result.loginSent += 1
        continue
      }

      if (isInviteReminderDue(view, policy, now)) {
        const { token, hash } = createInviteRedeemToken()
        const actionLink = `${settings.inviteAcceptUrl}?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`
        const expiresAt = view.metadata.invite_expires_at
        await sendInviteReminderEmail(settings, {
          to: email,
          actionLink,
          fullName,
          expiresAt: typeof expiresAt === "string" ? expiresAt : null,
        })

        const metadata = metadataOf(user)
        metadata.invite_redeem_token_hash = hash
        metadata.invite_reminder_sent_at = new Date().toISOString()
        const { error: sentError } = await admin.auth.admin.updateUserById(user.id, {
          user_metadata: metadata,
        })
        if (sentError) throw sentError
        result.inviteSent += 1
      }
    } catch (error) {
      console.error("[access-reminders]", user.id, error)
      result.errors += 1
    }
  }

  return result
}