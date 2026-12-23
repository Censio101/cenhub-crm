"use client"

import { useSyncExternalStore } from "react"

/** Times are shown in minutes, so twice a minute keeps every one of them right. */
const TICK_MS = 30_000

let now = Date.now()
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

function tick() {
  now = Date.now()
  for (const listener of listeners) listener()
}

/** Browsers slow timers down in a hidden tab, so catch up as soon as it is shown again. */
function tickWhenVisible() {
  if (document.visibilityState === "visible") tick()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!timer) {
    now = Date.now()
    timer = setInterval(tick, TICK_MS)
    document.addEventListener("visibilitychange", tickWhenVisible)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
      document.removeEventListener("visibilitychange", tickWhenVisible)
    }
  }
}

const subscribeToNothing = () => () => {}
const getNow = () => now

/** The current time, shared by the whole page. Only components that use it re-render. */
export function useNow(enabled = true): number {
  return useSyncExternalStore(enabled ? subscribe : subscribeToNothing, getNow, getNow)
}
