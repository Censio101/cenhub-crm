"use client"

import { useParams } from "next/navigation"

import { AdminClientFollowUpPanel } from "@/components/admin/AdminClientFollowUpPanel"

export default function AdminClientFollowUpPage() {
  const { slug } = useParams<{ slug: string }>()
  if (!slug) return null
  return <AdminClientFollowUpPanel key={slug} slug={slug} />
}
