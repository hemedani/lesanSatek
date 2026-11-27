import type { ReactNode } from "react";
import {
  Bell,
  CheckCircle2,
  FilePlus2,
  GitBranch,
  Link2,
  PenLine,
  RefreshCw,
  Send,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  LINK_ENTITY_TYPE_LABELS,
  LINK_RELATION_LABELS,
  ROUTING_ACTION_LABELS,
  ROUTING_STATUS_LABELS,
  ROUTING_STATUS_TONES,
  SIGNATURE_ROLE_LABELS,
  SIGNATURE_STATUS_LABELS,
  SIGNATURE_STATUS_TONES,
  historyActionLabel,
  labelOf,
  toneClass,
  toneOf,
  type CorrespondenceTone,
} from "@/lib/correspondence-labels";
import { formatJalaliDateTime } from "@/lib/correspondence-format";
import {
  personDisplayName,
  type CorrespondenceTimeline,
} from "@/components/correspondence/document-types";

interface TimelineEvent {
  id: string;
  date?: string;
  title: string;
  description?: string;
  meta?: ReactNode;
  icon: LucideIcon;
  tone: CorrespondenceTone;
}

const HISTORY_ICONS: Record<string, LucideIcon> = {
  created: FilePlus2,
  registered: CheckCircle2,
  sent: Send,
  received: Send,
  referred: GitBranch,
  assigned: UserPlus,
  replied: Send,
  signed: PenLine,
  signature_rejected: PenLine,
  completed: CheckCircle2,
  archived: RefreshCw,
  cancelled: RefreshCw,
  status_changed: RefreshCw,
};

const HISTORY_TONES: Record<string, CorrespondenceTone> = {
  created: "iris",
  registered: "sky",
  sent: "sky",
  received: "emerald",
  referred: "sky",
  assigned: "iris",
  replied: "iris",
  signed: "emerald",
  signature_rejected: "rose",
  completed: "emerald",
  archived: "fog",
  cancelled: "rose",
  status_changed: "amber",
};

function timeOf(value?: string): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function detailText(details?: Record<string, unknown>): string | undefined {
  if (!details) return undefined;
  const keys = ["note", "comment", "reason", "message", "status", "number"];
  for (const key of keys) {
    const value = details[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

function eventFromHistory(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return (timeline.history ?? []).map((entry, index) => {
    const action = entry.action;
    const details = detailText(entry.details);
    const unit = entry.unit?.name;
    const performer = entry.performed?.name;
    const description = [performer, unit, details].filter(Boolean).join(" · ") || undefined;

    return {
      id: `history-${entry.performed?.at || index}`,
      date: entry.performed?.at,
      title: historyActionLabel(action),
      description,
      icon: (action && HISTORY_ICONS[action]) || RefreshCw,
      tone: (action && HISTORY_TONES[action]) || "fog",
    };
  });
}

function eventFromRoutings(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return (timeline.routings ?? []).map((routing, index) => {
    const target =
      routing.toUnit?.name ||
      (routing.toUser ? personDisplayName(routing.toUser) : undefined) ||
      "مقصد نامشخص";
    const actionLabel = labelOf(ROUTING_ACTION_LABELS, routing.action, "ارجاع");
    const statusLabel = labelOf(ROUTING_STATUS_LABELS, routing.status, routing.status || "");
    const from = routing.fromUnit?.name || (routing.fromUser ? personDisplayName(routing.fromUser) : "");
    const description =
      [routing.instruction, from ? `از ${from}` : ""].filter(Boolean).join(" · ") || undefined;

    return {
      id: `routing-${routing._id || index}`,
      date: routing.createdAt || routing.dueDate,
      title: `${actionLabel} به ${target}`,
      description,
      meta: (
        <span className="flex flex-wrap items-center gap-1.5">
          {statusLabel && (
            <Badge
              variant="outline"
              className={cn(
                "text-[10px]",
                toneClass(toneOf(ROUTING_STATUS_TONES, routing.status)),
              )}
            >
              {statusLabel}
            </Badge>
          )}
          {routing.isUrgent && (
            <Badge variant="outline" className="border-rose-500/20 bg-rose-500/10 text-[10px] text-rose-300">
              فوری
            </Badge>
          )}
          {routing.isBlocking && (
            <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-300">
              مسدودکننده
            </Badge>
          )}
          {routing.dueDate && (
            <span className="text-[10px] text-fog/55">مهلت: {formatJalaliDateTime(routing.dueDate)}</span>
          )}
        </span>
      ),
      icon: Send,
      tone: "sky",
    };
  });
}

function eventFromSignatures(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return (timeline.signatures ?? []).map((signature, index) => {
    const role = labelOf(SIGNATURE_ROLE_LABELS, signature.role, "امضا");
    const status = labelOf(SIGNATURE_STATUS_LABELS, signature.status, signature.status || "");
    const person = signature.user ? personDisplayName(signature.user) : undefined;
    const description = [person, signature.unit?.name, signature.comment]
      .filter(Boolean)
      .join(" · ") || undefined;

    return {
      id: `signature-${signature._id || index}`,
      date: signature.signedAt || signature.createdAt,
      title: `امضا — ${role}`,
      description,
      meta: status ? (
        <Badge
          variant="outline"
          className={cn(
            "text-[10px]",
            toneClass(toneOf(SIGNATURE_STATUS_TONES, signature.status)),
          )}
        >
          {status}
        </Badge>
      ) : undefined,
      icon: PenLine,
      tone: signature.status === "rejected" ? "rose" : signature.status === "signed" ? "emerald" : "amber",
    };
  });
}

function eventFromLinks(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return (timeline.links ?? []).map((link, index) => {
    const entity = labelOf(LINK_ENTITY_TYPE_LABELS, link.entityType, link.entityType || "موجودیت");
    const relation = labelOf(LINK_RELATION_LABELS, link.relation, link.relation || "");
    const description = [relation, link.note].filter(Boolean).join(" · ") || link.entityId;

    return {
      id: `link-${link._id || index}`,
      date: link.createdAt,
      title: `پیوند ${entity}`,
      description,
      meta: link.autoCreated ? (
        <span className="text-[10px] text-fog/50">ایجاد خودکار</span>
      ) : undefined,
      icon: Link2,
      tone: "iris",
    };
  });
}

function eventFromNotifications(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return (timeline.notifications ?? []).map((notification, index) => ({
    id: `notification-${notification._id || index}`,
    date: notification.createdAt,
    title: notification.title || "اطلاع‌رسانی",
    description: notification.body,
    meta: notification.readAt ? (
      <span className="text-[10px] text-emerald-300/80">خوانده‌شده</span>
    ) : (
      <span className="text-[10px] text-amber-300/80">خوانده‌نشده</span>
    ),
    icon: Bell,
    tone: notification.readAt ? "emerald" : "amber",
  }));
}

function buildEvents(timeline: CorrespondenceTimeline): TimelineEvent[] {
  return [
    ...eventFromHistory(timeline),
    ...eventFromRoutings(timeline),
    ...eventFromSignatures(timeline),
    ...eventFromLinks(timeline),
    ...eventFromNotifications(timeline),
  ].sort((a, b) => timeOf(b.date) - timeOf(a.date));
}

export function CorrespondenceDocumentTimeline({ timeline }: { timeline: CorrespondenceTimeline }) {
  const events = buildEvents(timeline);

  return (
    <Card variant="glass">
      <CardHeader className="border-b border-steel-border/15">
        <CardTitle className="flex items-center gap-2 text-body-sm">
          <GitBranch className="size-4 text-frost-link" aria-hidden="true" />
          گردش کار
          {events.length > 0 && (
            <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] font-normal text-fog/70">
              {events.length.toLocaleString("fa-IR")}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-1">
        {events.length === 0 ? (
          <p className="py-6 text-center text-body-sm text-fog/60">
            هنوز رویدادی برای این مکاتبه ثبت نشده است.
          </p>
        ) : (
          <ol className="relative space-y-5">
            <span
              aria-hidden="true"
              className="absolute inset-y-1 start-[15px] w-px bg-steel-border/25"
            />
            {events.map((event) => {
              const Icon = event.icon;
              return (
                <li key={event.id} className="relative flex gap-3">
                  <span
                    className={cn(
                      "relative z-[1] flex size-8 shrink-0 items-center justify-center rounded-full border",
                      toneClass(event.tone),
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <p className="text-body-sm font-medium text-moonlight">{event.title}</p>
                      {event.date && (
                        <time
                          dateTime={event.date}
                          className="shrink-0 text-[10px] text-fog/50"
                        >
                          {formatJalaliDateTime(event.date)}
                        </time>
                      )}
                    </div>
                    {event.description && (
                      <p className="mt-1 break-words text-caption leading-6 text-fog/70">
                        {event.description}
                      </p>
                    )}
                    {event.meta && <div className="mt-1.5">{event.meta}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
