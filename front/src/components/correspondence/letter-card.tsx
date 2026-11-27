import Link from "next/link";
import { Building2, CalendarClock, CalendarDays, ChevronLeft, UserRound } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { formatJalaliDate } from "@/lib/correspondence-format";
import { CorrespondenceStatusBadge } from "@/components/correspondence/status-badge";
import { CorrespondenceDirectionBadge } from "@/components/correspondence/direction-badge";
import { CorrespondencePriorityBadge } from "@/components/correspondence/priority-badge";
import { CorrespondenceConfidentialityBadge } from "@/components/correspondence/confidentiality-badge";

export interface CorrespondenceListItem {
  _id: string;
  number?: string;
  referenceNumber?: string;
  subject?: string;
  summary?: string;
  direction?: string;
  type?: string;
  status?: string;
  priority?: string;
  confidentiality?: string;
  dueDate?: string;
  registeredAt?: string;
  sentAt?: string;
  receivedAt?: string;
  createdAt?: string;
  sender?: {
    kind?: string;
    external?: { name?: string; organizationName?: string };
  };
  senderUnit?: { _id?: string; name?: string };
  ownerUnit?: { _id?: string; name?: string };
  assignedTo?: { _id?: string; first_name?: string; last_name?: string };
  readByUsers?: { _id?: string }[];
}

interface LetterCardProps {
  item: CorrespondenceListItem;
  href: string;
  unread?: boolean;
  overdue?: boolean;
  className?: string;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: (id: string) => void;
}

function personName(person?: { first_name?: string; last_name?: string }): string {
  return [person?.first_name, person?.last_name].filter(Boolean).join(" ");
}

export function CorrespondenceLetterCard({
  item,
  href,
  unread = false,
  overdue = false,
  className,
  selectable = false,
  selected = false,
  onToggle,
}: LetterCardProps) {
  const senderLabel =
    item.senderUnit?.name ||
    item.sender?.external?.organizationName ||
    item.sender?.external?.name ||
    personName(item.assignedTo) ||
    item.ownerUnit?.name ||
    "بدون فرستنده";
  const dateLabel = formatJalaliDate(item.registeredAt || item.createdAt);

  return (
    <div className={cn("group/letter relative", className)}>
      <Link
        href={href}
        className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-electric-iris/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
      <Card
        variant="glass"
        className="h-full cursor-pointer [--card-spacing:--spacing(4)] transition-all duration-200 hover:-translate-y-0.5 hover:border-frost-link/35 hover:shadow-[0_12px_32px_-16px_rgba(182,217,252,0.35)] motion-reduce:hover:translate-y-0"
      >
        <CardContent>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.number && (
                  <span
                    dir="ltr"
                    className="rounded-md border border-steel-border/40 bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-fog"
                  >
                    {item.number}
                  </span>
                )}
                {unread && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-electric-iris/25 bg-electric-iris/10 px-2 py-0.5 text-[11px] font-medium text-frost-link">
                    <span className="size-1.5 rounded-full bg-electric-iris" aria-hidden="true" />
                    جدید
                  </span>
                )}
                <CorrespondenceStatusBadge status={item.status} />
                <CorrespondenceDirectionBadge direction={item.direction} />
                <CorrespondenceConfidentialityBadge confidentiality={item.confidentiality} />
                {item.priority && item.priority !== "Normal" && (
                  <CorrespondencePriorityBadge priority={item.priority} />
                )}
              </div>

              <h3 className="line-clamp-2 text-body-sm font-medium leading-6 text-moonlight transition-colors duration-200 group-hover/letter:text-glacier">
                {item.subject || "بدون موضوع"}
              </h3>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-fog/70">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  {item.senderUnit?.name ? (
                    <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <UserRound className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{senderLabel}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {dateLabel}
                </span>
                {item.dueDate && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5",
                      overdue ? "text-amber-400" : undefined,
                    )}
                  >
                    <CalendarClock className="size-3.5" aria-hidden="true" />
                    مهلت: {formatJalaliDate(item.dueDate)}
                  </span>
                )}
              </div>
            </div>

            <ChevronLeft
              className="mt-1 size-5 shrink-0 text-fog/40 transition-all duration-200 group-hover/letter:-translate-x-0.5 group-hover/letter:text-frost-link"
              aria-hidden="true"
            />
          </div>
        </CardContent>
      </Card>
      </Link>
      {selectable && (
        <div className="absolute top-3 end-3 z-10 rounded-md bg-midnight-ink/70 p-1 backdrop-blur-sm">
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggle?.(item._id)}
            aria-label="انتخاب مکاتبه"
          />
        </div>
      )}
    </div>
  );
}
