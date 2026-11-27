"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CheckCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverPortal,
  PopoverPositioner,
  PopoverPopup,
  PopoverTrigger,
} from "@/components/ui/popover";
import { count as countNotifications } from "@/app/actions/correspondenceNotification/count";
import { gets as getNotifications } from "@/app/actions/correspondenceNotification/gets";
import { markRead as markNotificationRead } from "@/app/actions/correspondenceNotification/markRead";
import { markAllRead as markAllNotificationsRead } from "@/app/actions/correspondenceNotification/markAllRead";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { readCount } from "@/lib/correspondence-url";
import { formatJalaliDateTime } from "@/lib/correspondence-format";
import { cn } from "@/lib/utils";
import type { PanelId } from "@/lib/nav-config";

const PANEL_BASE: Partial<Record<PanelId, string>> = {
  requests: "/requests/correspondence",
  "unit-head": "/unit-head/correspondence",
  orghead: "/orghead/correspondence",
  admin: "/admin/correspondence",
};

interface NotificationItem {
  _id: string;
  title?: string;
  body?: string;
  status?: string;
  readAt?: string;
  createdAt?: string;
  correspondence?: { _id?: string; number?: string; subject?: string };
}

interface NotificationBellProps {
  panel: PanelId;
}

export function NotificationBell({ panel }: NotificationBellProps) {
  const basePath = PANEL_BASE[panel];
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);

  const refresh = useCallback(async () => {
    if (!basePath) return;
    setLoading(true);
    try {
      const [countResult, listResult] = await Promise.all([
        countNotifications({ unread: true }),
        getNotifications({ unread: true, limit: 10 }),
      ]);
      setUnreadCount(readCount(countResult.body));
      setItems(listResult.success ? ((listResult.body as NotificationItem[]) ?? []) : []);
    } finally {
      setLoading(false);
    }
  }, [basePath]);

  useEffect(() => {
    if (!basePath) return;
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [basePath, pathname, refresh]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, refresh]);

  if (!basePath) return null;

  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      const result = await markAllNotificationsRead({});
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      await refresh();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (item: NotificationItem) => {
    setOpen(false);
    if (!item.readAt) {
      const result = await markNotificationRead({ _id: item._id });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    }
    const correspondenceId = item.correspondence?._id;
    if (correspondenceId) {
      router.push(`${basePath}/${correspondenceId}`);
    } else {
      await refresh();
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={
              unreadCount > 0
                ? `اعلان‌ها، ${unreadCount.toLocaleString("fa-IR")} خوانده‌نشده`
                : "اعلان‌ها"
            }
            className="relative h-10 w-10 rounded-lg text-fog hover:bg-white/[0.04] hover:text-glacier"
          />
        }
      >
        <Bell className="size-5" />
        {unreadCount > 0 && (
          <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-electric-iris px-1 text-[10px] font-bold leading-none text-white shadow-[0_0_10px_-2px_rgba(102,58,243,0.8)]">
            {unreadCount > 99 ? "۹۹+" : unreadCount.toLocaleString("fa-IR")}
          </span>
        )}
      </PopoverTrigger>

      <PopoverPortal>
        <PopoverPositioner side="bottom" align="end" sideOffset={8} className="z-50">
          <PopoverPopup className="w-80 p-0" dir="rtl">
            <div className="flex items-center justify-between gap-3 border-b border-steel-border/30 px-4 py-3">
              <div className="flex items-center gap-2">
                <Bell className="size-4 text-frost-link" aria-hidden="true" />
                <span className="text-body-sm font-medium text-moonlight">اعلان‌ها</span>
              </div>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleMarkAll}
                disabled={markingAll || unreadCount === 0}
                className="gap-1.5 text-frost-link"
              >
                {markingAll ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CheckCheck className="size-3.5" />
                )}
                خواندن همه
              </Button>
            </div>

            <div className="max-h-96 overflow-y-auto">
              {loading && items.length === 0 ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="size-5 animate-spin text-frost-link" />
                </div>
              ) : items.length === 0 ? (
                <p className="px-4 py-10 text-center text-body-sm text-fog">
                  اعلان خوانده‌نشده‌ای ندارید.
                </p>
              ) : (
                <ul className="divide-y divide-steel-border/20">
                  {items.map((item) => (
                    <li key={item._id}>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item)}
                        className={cn(
                          "flex w-full flex-col gap-1 px-4 py-3 text-start transition-colors hover:bg-white/[0.03]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-electric-iris/50",
                        )}
                      >
                        <span className="flex items-start gap-2">
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-electric-iris" aria-hidden="true" />
                          <span className="line-clamp-2 text-body-sm font-medium text-moonlight">
                            {item.title || item.correspondence?.subject || "اعلان مکاتبه"}
                          </span>
                        </span>
                        {item.body && (
                          <span className="line-clamp-2 ps-3.5 text-caption text-fog/75">
                            {item.body}
                          </span>
                        )}
                        <span className="ps-3.5 text-[11px] text-fog/50">
                          {formatJalaliDateTime(item.createdAt)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </PopoverPopup>
        </PopoverPositioner>
      </PopoverPortal>
    </Popover>
  );
}
