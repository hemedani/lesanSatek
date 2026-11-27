"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  CalendarClock,
  Check,
  CheckCheck,
  Loader2,
  Mail,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CorrespondenceEmpty } from "@/components/correspondence/correspondence-empty";
import { CorrespondenceStatusBadge } from "@/components/correspondence/status-badge";
import { decide } from "@/app/actions/correspondenceRouting/decide";
import { complete } from "@/app/actions/correspondenceRouting/complete";
import { markRead } from "@/app/actions/correspondenceRouting/markRead";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { formatJalaliDateTime } from "@/lib/correspondence-format";
import {
  ROUTING_ACTION_LABELS,
  ROUTING_STATUS_LABELS,
  ROUTING_STATUS_TONES,
  TONE_CLASSES,
  type RoutingAction,
  type RoutingStatus,
} from "@/lib/correspondence-labels";
import { cn } from "@/lib/utils";

export interface CorrespondenceTaskItem {
  _id: string;
  action?: string;
  status?: string;
  instruction?: string;
  dueDate?: string;
  readAt?: string;
  createdAt?: string;
  isUrgent: boolean;
  isBlocking: boolean;
  correspondenceId: string;
  correspondenceNumber?: string;
  correspondenceSubject?: string;
  correspondenceStatus?: string;
  correspondenceConfidentiality?: string;
  fromUnitName?: string;
  fromUserName?: string;
  toUnitName?: string;
  toUserName?: string;
}

interface CorrespondenceTasksProps {
  tasks: CorrespondenceTaskItem[];
  basePath: string;
  nowMs: number;
}

interface TaskGroup {
  key: "overdue" | "today" | "week" | "later";
  label: string;
  tasks: CorrespondenceTaskItem[];
}

function groupTasks(tasks: CorrespondenceTaskItem[], nowMs: number): TaskGroup[] {
  const endOfToday = new Date(nowMs);
  endOfToday.setHours(23, 59, 59, 999);
  const endOfWeek = endOfToday.getTime() + 6 * 24 * 60 * 60 * 1000;

  const groups: TaskGroup[] = [
    { key: "overdue", label: "عقب‌افتاده", tasks: [] },
    { key: "today", label: "امروز", tasks: [] },
    { key: "week", label: "این هفته", tasks: [] },
    { key: "later", label: "بعدتر", tasks: [] },
  ];

  for (const task of tasks) {
    const due = task.dueDate ? new Date(task.dueDate).getTime() : Number.NaN;
    const isClosed = task.status === "done" || task.status === "rejected" || task.status === "cancelled";

    if (!Number.isNaN(due) && !isClosed && due < nowMs) {
      groups[0].tasks.push(task);
    } else if (!Number.isNaN(due) && due <= endOfToday.getTime()) {
      groups[1].tasks.push(task);
    } else if (!Number.isNaN(due) && due <= endOfWeek) {
      groups[2].tasks.push(task);
    } else {
      groups[3].tasks.push(task);
    }
  }

  for (const group of groups) {
    group.tasks.sort((a, b) => {
      if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
      const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return aDue - bDue;
    });
  }

  return groups.filter((group) => group.tasks.length > 0);
}

function taskActionLabel(action?: string): string {
  return action
    ? ROUTING_ACTION_LABELS[action as RoutingAction] ?? action
    : "ارجاع";
}

function taskStatusBadge(status?: string) {
  if (!status) return null;
  return (
    <Badge
      variant="outline"
      className={cn("text-[10px]", TONE_CLASSES[ROUTING_STATUS_TONES[status as RoutingStatus] ?? "fog"])}
    >
      {ROUTING_STATUS_LABELS[status as RoutingStatus] ?? status}
    </Badge>
  );
}

type TaskDialogMode = "approve" | "reject" | "complete";

export function CorrespondenceTasks({ tasks, basePath, nowMs }: CorrespondenceTasksProps) {
  const router = useRouter();
  const groups = groupTasks(tasks, nowMs);
  const [activeTask, setActiveTask] = useState<CorrespondenceTaskItem | null>(null);
  const [mode, setMode] = useState<TaskDialogMode>("approve");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [readingId, setReadingId] = useState<string | null>(null);

  if (tasks.length === 0) {
    return <CorrespondenceEmpty variant="tasks" />;
  }

  const openDialog = (task: CorrespondenceTaskItem, nextMode: TaskDialogMode) => {
    setActiveTask(task);
    setMode(nextMode);
    setComment("");
  };

  const closeDialog = () => {
    if (saving) return;
    setActiveTask(null);
    setComment("");
  };

  const submit = async () => {
    if (!activeTask) return;
    setSaving(true);
    try {
      const result =
        mode === "complete"
          ? await complete({
              _id: activeTask._id,
              ...(comment.trim() ? { comment: comment.trim() } : {}),
            })
          : await decide({
              _id: activeTask._id,
              decision: mode === "approve" ? "approve" : "reject",
              ...(comment.trim() ? { comment: comment.trim() } : {}),
            });

      if (result.success) {
        toast.success(
          mode === "complete"
            ? "وظیفه انجام‌شده علامت خورد."
            : mode === "approve"
              ? "وظیفه تأیید شد."
              : "وظیفه رد شد.",
        );
        setActiveTask(null);
        setComment("");
        router.refresh();
        return;
      }

      toast.error(mapCorrespondenceError(result.body?.message));
    } catch {
      toast.error("خطا در انجام وظیفه");
    } finally {
      setSaving(false);
    }
  };

  const markTaskRead = async (task: CorrespondenceTaskItem) => {
    setReadingId(task._id);
    try {
      const result = await markRead({ _id: task._id });
      if (result.success) {
        toast.success("وظیفه خوانده‌شده علامت خورد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در علامت‌گذاری وظیفه");
    } finally {
      setReadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.key} className="space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-body font-semibold text-moonlight">{group.label}</h2>
            <Badge variant="outline" className="text-[10px] text-fog/70">
              {group.tasks.length.toLocaleString("fa-IR")}
            </Badge>
          </div>

          <div className="grid gap-3">
            {group.tasks.map((task) => {
              const isClosed =
                task.status === "done" ||
                task.status === "rejected" ||
                task.status === "cancelled";
              const isCc = task.action === "cc";
              const canAct = !isClosed && !isCc;
              const overdue = group.key === "overdue";

              return (
                <Card
                  key={task._id}
                  variant="glass"
                  className={cn(overdue && "border-rose-500/30")}
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <Link
                          href={`${basePath}/${task.correspondenceId}`}
                          className="inline-flex items-center gap-1.5 text-body font-semibold text-moonlight outline-none transition-colors hover:text-frost-link focus-visible:ring-2 focus-visible:ring-electric-iris/50"
                        >
                          <Mail className="size-4 shrink-0 text-fog/60" aria-hidden="true" />
                          <span className="truncate">
                            {task.correspondenceSubject ||
                              (task.correspondenceNumber
                                ? `مکاتبه شماره ${task.correspondenceNumber}`
                                : "مکاتبه")}
                          </span>
                        </Link>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-fog/60">
                          <span>{taskActionLabel(task.action)}</span>
                          {task.correspondenceNumber && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span dir="ltr">{task.correspondenceNumber}</span>
                            </>
                          )}
                          {task.correspondenceStatus && (
                            <>
                              <span aria-hidden="true">·</span>
                              <CorrespondenceStatusBadge status={task.correspondenceStatus} />
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {taskStatusBadge(task.status)}
                        {task.isUrgent && (
                          <Badge
                            variant="outline"
                            className="border-rose-500/30 bg-rose-500/10 text-[10px] text-rose-300"
                          >
                            فوری
                          </Badge>
                        )}
                        {task.isBlocking && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-300"
                          >
                            مسدودکننده
                          </Badge>
                        )}
                      </div>
                    </div>

                    {task.instruction && (
                      <p className="line-clamp-2 text-body-sm leading-7 text-fog/75">
                        {task.instruction}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-fog/55">
                      {(task.fromUnitName || task.fromUserName || task.toUnitName || task.toUserName) && (
                        <span className="inline-flex items-center gap-1.5">
                          <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                          {[task.fromUnitName || task.fromUserName, task.toUnitName || task.toUserName]
                            .filter(Boolean)
                            .join(" ← ")}
                        </span>
                      )}
                      {task.dueDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" aria-hidden="true" />
                          مهلت: {formatJalaliDateTime(task.dueDate)}
                        </span>
                      )}
                      {overdue && (
                        <span className="inline-flex items-center gap-1.5 text-rose-300">
                          <ShieldAlert className="size-3.5" aria-hidden="true" />
                          از مهلت گذشته
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-steel-border/20 pt-3">
                      {!task.readAt && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => void markTaskRead(task)}
                          disabled={readingId === task._id}
                        >
                          {readingId === task._id ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCheck className="size-4" aria-hidden="true" />
                          )}
                          خوانده شد
                        </Button>
                      )}

                      {canAct && task.action !== "sign" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => openDialog(task, "approve")}
                          >
                            <Check className="size-4" aria-hidden="true" />
                            تأیید
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-rose-300"
                            onClick={() => openDialog(task, "reject")}
                          >
                            <X className="size-4" aria-hidden="true" />
                            رد
                          </Button>
                        </>
                      )}

                      {canAct && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => openDialog(task, "complete")}
                        >
                          <CheckCheck className="size-4" aria-hidden="true" />
                          انجام شد
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      <Dialog open={activeTask !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-moonlight">
              {mode === "approve"
                ? "تأیید وظیفه"
                : mode === "reject"
                  ? "رد وظیفه"
                  : "ثبت انجام وظیفه"}
            </DialogTitle>
            <DialogDescription>
              {mode === "reject"
                ? "دلیل رد را وارد کنید تا در گردش کار ثبت شود."
                : "در صورت نیاز توضیحی برای این اقدام ثبت کنید."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="task-comment">
              توضیح {mode === "reject" && <span className="text-ember">*</span>}
            </Label>
            <Textarea
              id="task-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={4}
              placeholder="توضیح این اقدام"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={() => void submit()}
              disabled={saving || (mode === "reject" && !comment.trim())}
              variant={mode === "reject" ? "destructive" : "default"}
              className="gap-1.5"
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {mode === "approve" ? "تأیید" : mode === "reject" ? "رد وظیفه" : "ثبت انجام"}
            </Button>
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={saving}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
