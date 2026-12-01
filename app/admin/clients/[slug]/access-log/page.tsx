"use client"

import { Suspense } from "react"
import { useParams } from "next/navigation"

import { AccessLogBoard } from "@/components/admin/AccessLogBoard"

export default function AdminClientAccessLogPage() {
  const params = useParams<{ slug: string }>()
  const slug = params.slug
  if (!slug) return null
  return (
    <Suspense fallback={null}>
      <AccessLogBoard clientSlug={slug} />
    </Suspense>
  )
}
