import type { Metadata } from "next"

/** The page is a client component, so its tab title is set here. */
export const metadata: Metadata = {
  title: "Logget ud – Cenhub CRM",
}

export default function LoggetUdLayout({ children }: { children: React.ReactNode }) {
  return children
}
