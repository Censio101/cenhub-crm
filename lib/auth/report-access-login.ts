"use client"

import { createClient } from "@/lib/supabase/client"
import { sessionIdFromAccessToken } from "@/lib/auth/access-session-id"

const storageKey = (sessionId: string) => `cenhub-access-login:${sessionId}`

/** Asks the server to record this session once. Safe to call on each page load. */
export async function reportAccessLogin(): Promise<void> {
  try {
    const supabase = createClient()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const sessionId = sessionIdFromAccessToken(session?.access_token)
    if (!sessionId) return
    const key = storageKey(sessionId)
    if (sessionStorage.getItem(key) === "1") return

    const response = await fetch("/api/auth/access-log", { method: "POST" })
    if (response.ok) sessionStorage.setItem(key, "1")
  } catch {
    // The next page load can try again. Sign-in itself does not depend on this.
  }
}

export async function signOutRecordingAccess(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" })
  } catch {
    // Still clear the browser session below.
  }
  try {
    const supabase = createClient()
    await supabase.auth.signOut()
  } catch {
    // The server route already clears the cookie when it can.
  }
}
