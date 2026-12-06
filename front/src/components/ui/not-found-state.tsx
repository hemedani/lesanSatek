import Link from "next/link"
import { ArrowRight, FileQuestion } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface NotFoundStateProps {
  /** Heading shown to the user. Always Persian. */
  title?: string
  /** One line explaining what probably happened. */
  message?: string
  /** Where the «بازگشت» control leads. */
  backHref?: string
  /** Label of the «بازگشت» control. */
  backLabel?: string
}

/**
 * The single not-found presentation for the whole app.
 *
 * It deliberately does not render `<main>`: every panel layout already provides
 * one via `PanelShell`, and the root `app/not-found.tsx` wraps this component in
 * its own `<main>`. Rendering two would nest landmarks.
 */
export function NotFoundState({
  title = "صفحه مورد نظر یافت نشد",
  message = "نشانی وارد‌شده وجود ندارد یا محتوای آن حذف شده است.",
  backHref = "/",
  backLabel = "بازگشت به صفحه اصلی",
}: NotFoundStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-frost/10">
        <FileQuestion className="size-8 text-frost-link" />
      </div>
      <h1 className="text-lg font-semibold text-moonlight">{title}</h1>
      <p className="mt-2 max-w-sm text-sm text-fog">{message}</p>
      <Link
        href={backHref}
        className={cn(buttonVariants({ variant: "outline" }), "mt-6 gap-2")}
      >
        <ArrowRight className="size-4" />
        {backLabel}
      </Link>
    </div>
  )
}
