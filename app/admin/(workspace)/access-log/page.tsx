import { Suspense } from "react"

import { AccessLogBoard } from "@/components/admin/AccessLogBoard"

export default function AdminAccessLogPage() {
  return (
    <Suspense fallback={null}>
      <AccessLogBoard showAudienceTabs />
    </Suspense>
  )
}
