import type { Metadata } from "next"
import { DocShell } from "@/components/help/doc-shell"
import { DocArticle } from "@/components/help/doc-article"
import { getHelpTopic } from "@/components/help/content"

export async function generateMetadata(): Promise<Metadata> {
  const topic = getHelpTopic("doc-finance")
  return {
    title: `${topic?.title ?? "مستندات"} | ساتک`,
    description: topic?.description ?? "راهنمای کاربری سامانه ساتک",
  }
}

export default function FinancePage() {
  const topic = getHelpTopic("doc-finance")
  if (!topic) return null
  return (
    <DocShell>
      <DocArticle topic={topic} />
    </DocShell>
  )
}
