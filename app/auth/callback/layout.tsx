import type { Metadata } from "next"

/** The page is a client component, so its tab title is set here. */
export const metadata: Metadata = {
  title: "Logger ind – Cenhub CRM",
}

export default function AuthCallbackLayout({ children }: { children: React.ReactNode }) {
  return children
}
