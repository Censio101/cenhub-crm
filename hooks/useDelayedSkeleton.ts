"use client"

import { useEffect, useRef, useState } from "react"

const SHOW_AFTER_MS = 200
const MIN_VISIBLE_MS = 400

/** Avoid a skeleton flash on fast responses, and avoid a flicker if it does appear. */
export function useDelayedSkeleton(loading: boolean): boolean {
  const [visible, setVisible] = useState(false)
  const shownAt = useRef<number | null>(null)

  useEffect(() => {
    if (!loading) {
      if (shownAt.current === null) {
        setVisible(false)
        return
      }
      const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current))
      const hide = window.setTimeout(() => {
        shownAt.current = null
        setVisible(false)
      }, remaining)
      return () => window.clearTimeout(hide)
    }

    const show = window.setTimeout(() => {
      shownAt.current = Date.now()
      setVisible(true)
    }, SHOW_AFTER_MS)
    return () => window.clearTimeout(show)
  }, [loading])

  return visible
}
