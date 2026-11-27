import type { Metadata } from "next"
import { DocShell } from "@/components/help/doc-shell"
import { DocArticle } from "@/components/help/doc-article"
import { getHelpTopic } from "@/components/help/content"

export async function generateMetadata(): Promise<Metadata> {
  const topic = getHelpTopic("doc-user-roles")
  return {
    title: `${topic?.title ?? "مستندات"} | ساتک`,
    description: topic?.description ?? "راهنمای کاربری سامانه ساتک",
  }
}

export default function UserRolesPage() {
  const topic = getHelpTopic("doc-user-roles")
  if (!topic) return null
  return (
    <DocShell>
      <DocArticle topic={topic} />
    </DocShell>
  )
}
