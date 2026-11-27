import Link from "next/link";

import { cn } from "@/lib/utils";
import { buildQuery, withQuery } from "@/lib/correspondence-url";

export type CorrespondenceInboxFilter =
  | "all"
  | "unread"
  | "overdue"
  | "pendingSignature"
  | "drafts";

export const INBOX_FILTERS: { value: CorrespondenceInboxFilter; label: string }[] = [
  { value: "all", label: "همه" },
  { value: "unread", label: "خوانده‌نشده" },
  { value: "overdue", label: "دارای تأخیر" },
  { value: "pendingSignature", label: "در انتظار امضا" },
  { value: "drafts", label: "پیش‌نویس‌ها" },
];

interface CorrespondenceTabsProps {
  basePath: string;
  active: CorrespondenceInboxFilter;
  counts: Record<CorrespondenceInboxFilter, number>;
}

export function CorrespondenceTabs({ basePath, active, counts }: CorrespondenceTabsProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 rounded-xl border border-steel-border/25 bg-graphite-plate/30 p-1.5 backdrop-blur-sm"
      role="tablist"
      aria-label="فیلترهای صندوق ورودی"
    >
      {INBOX_FILTERS.map((filter) => {
        const isActive = filter.value === active;
        const href = withQuery(
          basePath,
          buildQuery({
            filter: filter.value === "all" ? undefined : filter.value,
          }),
        );

        return (
          <Link
            key={filter.value}
            href={href}
            role="tab"
            aria-selected={isActive}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-body-sm font-medium transition-all duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-iris/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              isActive
                ? "bg-electric-iris/15 text-frost-link shadow-[inset_0_0_0_1px_rgba(102,58,243,0.35)]"
                : "text-fog hover:bg-white/[0.03] hover:text-moonlight",
            )}
          >
            <span>{filter.label}</span>
            <span
              className={cn(
                "rounded-md px-1.5 py-0.5 text-[11px] tabular-nums",
                isActive
                  ? "bg-electric-iris/20 text-frost-link"
                  : "bg-white/[0.04] text-fog/70",
              )}
            >
              {counts[filter.value].toLocaleString("fa-IR")}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
