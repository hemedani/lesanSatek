"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  Check,
  CheckCircle2,
  GitBranch,
  Inbox,
  Loader2,
  Pencil,
  PenLine,
  Plus,
  Reply,
  Route,
  Send,
  Sparkles,
  Tags,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SearchSelect } from "@/components/form/form-search-select";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { useAuthStore } from "@/stores/authStore";
import { getEffectiveFeatures } from "@/lib/features";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { fetchUnitOptions, fetchUserOptions } from "@/lib/correspondence-pickers";
import {
  ACTION_LABELS,
  availableActions,
  permissionsFromUser,
  type CorrespondenceActionName,
} from "@/lib/correspondence-state";
import {
  CONFIDENTIALITY_LABELS,
  PRIORITY_LABELS,
  ROUTING_ACTION,
  ROUTING_ACTION_LABELS,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";
import { register } from "@/app/actions/correspondence/register";
import { send } from "@/app/actions/correspondence/send";
import { receive } from "@/app/actions/correspondence/receive";
import { refer } from "@/app/actions/correspondence/refer";
import { assign } from "@/app/actions/correspondence/assign";
import { complete } from "@/app/actions/correspondence/complete";
import { archive } from "@/app/actions/correspondence/archive";
import { cancel } from "@/app/actions/correspondence/cancel";
import { classify } from "@/app/actions/correspondence/classify";
import { suggestRouting } from "@/app/actions/correspondence/suggestRouting";
import { remove } from "@/app/actions/correspondence/remove";
import { update } from "@/app/actions/correspondence/update";
import { updateRelations } from "@/app/actions/correspondence/updateRelations";
import { getTimeline } from "@/app/actions/correspondence/getTimeline";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface ActionDocument {
  _id: string;
  status?: string;
  direction?: string;
  confidentiality?: string;
  subject?: string;
  number?: string;
}

interface CorrespondenceActionsProps {
  doc: ActionDocument;
  basePath: string;
}

interface ClassifyResult {
  categoryId?: string;
  type?: string;
  priority?: string;
  confidentiality?: string;
  confidence?: number;
  keywords?: string[];
  entities?: { type: string; value: string }[];
  summary?: string;
  applied?: boolean;
}

interface RoutingSuggestion {
  unitId: string;
  userId?: string;
  score?: number;
  reason?: string;
}

interface ReferRow {
  key: string;
  toUnitId: string;
  toUserId: string;
  action: string;
  instruction: string;
  dueDate: string;
  isUrgent: boolean;
  isBlocking: boolean;
  isCc: boolean;
}

const ACTION_ICONS: Record<CorrespondenceActionName, typeof Send> = {
  register: CheckCircle2,
  send: Send,
  receive: Inbox,
  refer: GitBranch,
  reply: Reply,
  assign: UserPlus,
  complete: Check,
  archive: Archive,
  cancel: XCircle,
  sign: PenLine,
};


const DIALOG_DESCRIPTION: Record<CorrespondenceActionName, string> = {
  register: "شماره و تاریخ ثبت را مشخص کنید؛ در صورت خالی بودن، شماره خودکار تولید می‌شود.",
  send: "مکاتبه خروجی پس از ارسال در وضعیت «ارسال‌شده» قرار می‌گیرد.",
  receive: "دریافت مکاتبه ورودی را تأیید کنید.",
  refer: "مکاتبه را به یک یا چند واحد یا کاربر ارجاع دهید.",
  reply: "پاسخ به این مکاتبه در صفحه جدید ایجاد می‌شود.",
  assign: "واحد مالک یا مسئول اقدام مکاتبه را تعیین کنید.",
  complete: "پس از انجام اقدامات، مکاتبه را تکمیل کنید.",
  archive: "مکاتبه بایگانی می‌شود و دیگر قابل ویرایش نخواهد بود.",
  cancel: "دلیل لغو الزامی است و پس از لغو، مکاتبه فقط خواندنی می‌شود.",
  sign: "امضای مکاتبه در انتظار تأیید شماست.",
};

export function CorrespondenceActions({ doc, basePath }: CorrespondenceActionsProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const activeRoleId = useAuthStore((state) => state.activeRoleId);

  const roleNames = user?.roles?.map((role) => role.name) ?? [];
  const permissions = permissionsFromUser({
    roleNames,
    features: getEffectiveFeatures(user, activeRoleId),
  });
  const actions = availableActions(doc, permissions).filter((action) => action !== "sign");

  const [active, setActive] = useState<CorrespondenceActionName | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [ownerUnitId, setOwnerUnitId] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [rows, setRows] = useState<ReferRow[]>([]);
  const rowSequence = useRef(0);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [applyingAI, setApplyingAI] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<"classify" | "routing" | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [classification, setClassification] = useState<ClassifyResult | null>(null);
  const [suggestions, setSuggestions] = useState<RoutingSuggestion[]>([]);
  const [unitNames, setUnitNames] = useState<Record<string, string>>({});
  const [userNames, setUserNames] = useState<Record<string, string>>({});

  const canUseAI = Boolean(permissions.canUseAI) && doc.confidentiality !== "Secret";

  function newRow(): ReferRow {
    rowSequence.current += 1;
    return {
      key: `routing-${rowSequence.current}`,
      toUnitId: "",
      toUserId: "",
      action: "refer",
      instruction: "",
      dueDate: "",
      isUrgent: false,
      isBlocking: false,
      isCc: false,
    };
  }

  function openAction(action: CorrespondenceActionName) {
    if (action === "reply") {
      router.push(`${basePath}/${doc._id}/reply`);
      return;
    }

    setFormError("");
    setNumber("");
    setDate("");
    setNote("");
    setReason("");
    setOwnerUnitId("");
    setAssignedToId("");
    setRows([newRow()]);
    setActive(action);
  }

  function closeDialog() {
    if (saving) return;
    setActive(null);
  }

  function openAI() {
    setAiError("");
    setAiMode(null);
    setClassification(null);
    setSuggestions([]);
    setAiOpen(true);
  }

  async function runClassify() {
    setAiMode("classify");
    setAiError("");
    setAiLoading(true);
    try {
      const result = await classify({ _id: doc._id });
      if (!result.success) {
        setAiError(mapCorrespondenceError(result.body?.message));
        return;
      }
      const body = (result.body ?? {}) as ClassifyResult;
      setClassification(body);
      if (body.applied) {
        toast.success("پیشنهادهای هوش مصنوعی روی مکاتبه ثبت شدند.");
        router.refresh();
      }
    } catch {
      setAiError("خطا در دریافت پیشنهاد دسته‌بندی");
    } finally {
      setAiLoading(false);
    }
  }

  async function runSuggestRouting() {
    setAiMode("routing");
    setAiError("");
    setAiLoading(true);
    try {
      const result = await suggestRouting({ _id: doc._id, limit: 5 });
      if (!result.success) {
        setAiError(mapCorrespondenceError(result.body?.message));
        return;
      }
      const list = Array.isArray(result.body) ? (result.body as RoutingSuggestion[]) : [];
      setSuggestions(list);

      const [units, users] = await Promise.all([
        fetchUnitOptions("", 500),
        fetchUserOptions("", 500),
      ]);
      setUnitNames(
        Object.fromEntries(units.filter((unit) => unit._id).map((unit) => [unit._id, unit.name])),
      );
      setUserNames(
        Object.fromEntries(users.filter((user) => user._id).map((user) => [user._id, user.name])),
      );
    } catch {
      setAiError("خطا در دریافت پیشنهاد مسیر ارجاع");
    } finally {
      setAiLoading(false);
    }
  }

  async function applyClassification() {
    if (!classification) return;
    setApplyingAI(true);
    try {
      const values: {
        _id: string;
        type?: never;
        priority?: never;
        confidentiality?: never;
      } = { _id: doc._id };
      if (classification.type) values.type = classification.type as never;
      if (classification.priority) values.priority = classification.priority as never;
      if (classification.confidentiality) {
        values.confidentiality = classification.confidentiality as never;
      }

      const result = await update(values);
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }

      if (classification.categoryId) {
        const relationResult = await updateRelations({
          _id: doc._id,
          categoryId: classification.categoryId,
        });
        if (!relationResult.success) {
          toast.error(mapCorrespondenceError(relationResult.body?.message));
          return;
        }
      }

      toast.success("پیشنهادهای دسته‌بندی روی مکاتبه اعمال شد.");
      setClassification({ ...classification, applied: true });
      router.refresh();
    } catch {
      toast.error("خطا در اعمال پیشنهادهای دسته‌بندی");
    } finally {
      setApplyingAI(false);
    }
  }

  function applySuggestion(suggestion: RoutingSuggestion) {
    openAction("refer");
    setRows([
      {
        ...newRow(),
        toUnitId: suggestion.unitId,
        toUserId: suggestion.userId ?? "",
        instruction: suggestion.reason ?? "",
      },
    ]);
    setAiOpen(false);
  }

  function updateRow(key: string, patch: Partial<ReferRow>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  async function finish(
    result: { success: boolean; body?: { message?: string } },
    successMessage: string,
  ) {
    if (result.success) {
      toast.success(successMessage);
      setActive(null);
      router.refresh();
      return;
    }
    toast.error(mapCorrespondenceError(result.body?.message));
  }

  async function submitAction() {
    if (!active) return;
    setFormError("");

    if (active === "cancel" && !reason.trim()) {
      setFormError("دلیل لغو را وارد کنید.");
      return;
    }

    if (active === "assign" && !ownerUnitId && !assignedToId) {
      setFormError("واحد مالک یا مسئول اقدام را تعیین کنید.");
      return;
    }

    if (active === "refer") {
      const validRows = rows.filter((row) => row.toUnitId || row.toUserId);
      if (validRows.length === 0) {
        setFormError("حداقل یک مقصد ارجاع انتخاب کنید.");
        return;
      }
      if (rows.some((row) => !row.toUnitId && !row.toUserId)) {
        setFormError("برای همه ردیف‌ها مقصد را انتخاب کنید یا ردیف خالی را حذف کنید.");
        return;
      }
    }

    setSaving(true);
    try {
      switch (active) {
        case "register": {
          const result = await register({
            _id: doc._id,
            ...(number.trim() ? { number: number.trim() } : {}),
            ...(date ? { date: new Date(date) } : {}),
          });
          if (!result.success && mapCorrespondenceError(result.body?.message).includes("تکراری")) {
            setFormError(mapCorrespondenceError(result.body?.message));
            return;
          }
          await finish(result, "مکاتبه ثبت و شماره‌گذاری شد");
          break;
        }
        case "send":
          await finish(
            await send({ _id: doc._id, ...(note.trim() ? { note: note.trim() } : {}) }),
            "مکاتبه ارسال شد",
          );
          break;
        case "receive":
          await finish(
            await receive({ _id: doc._id, ...(note.trim() ? { note: note.trim() } : {}) }),
            "دریافت مکاتبه ثبت شد",
          );
          break;
        case "complete": {
          const result = await complete({
            _id: doc._id,
            ...(note.trim() ? { comment: note.trim() } : {}),
          });
          if (!result.success) {
            const message = mapCorrespondenceError(result.body?.message);
            try {
              const timeline = await getTimeline(
                { _id: doc._id },
                {
                  _id: 1,
                  routings: {
                    _id: 1,
                    status: 1,
                    isBlocking: 1,
                    toUnit: { _id: 1, name: 1 },
                    toUser: { _id: 1, first_name: 1, last_name: 1 },
                  },
                },
              );
              const routings = timeline.success
                ? ((timeline.body ?? {}) as {
                    routings?: {
                      status?: string;
                      isBlocking?: boolean;
                      toUnit?: { name?: string };
                      toUser?: { first_name?: string; last_name?: string };
                    }[];
                  }).routings ?? []
                : [];
              const pending = routings.filter(
                (routing) =>
                  routing.isBlocking &&
                  routing.status !== "completed" &&
                  routing.status !== "cancelled",
              );
              if (pending.length > 0) {
                const labels = pending.map((routing) => {
                  const user = [routing.toUser?.first_name, routing.toUser?.last_name]
                    .filter(Boolean)
                    .join(" ");
                  return user || routing.toUnit?.name || "ارجاع بدون مقصد";
                });
                setFormError(`ارجاع‌های بازدارنده باز هستند: ${labels.join("، ")}`);
                return;
              }
            } catch {
              // fall back to the mapped server message
            }
            setFormError(message);
            return;
          }
          await finish(result, "مکاتبه تکمیل شد");
          break;
        }
        case "archive":
          await finish(await archive({ _id: doc._id }), "مکاتبه بایگانی شد");
          break;
        case "cancel":
          await finish(await cancel({ _id: doc._id, reason: reason.trim() }), "مکاتبه لغو شد");
          break;
        case "assign":
          await finish(
            await assign({
              _id: doc._id,
              ...(ownerUnitId ? { ownerUnitId } : {}),
              ...(assignedToId ? { assignedToId } : {}),
              ...(note.trim() ? { comment: note.trim() } : {}),
            }),
            "تخصیص مکاتبه به‌روزرسانی شد",
          );
          break;
        case "refer":
          await finish(
            await refer({
              _id: doc._id,
              routings: rows.map((row) => ({
                toUnitId: row.toUnitId,
                ...(row.toUserId ? { toUserId: row.toUserId } : {}),
                action: row.action as (typeof ROUTING_ACTION)[number],
                ...(row.instruction.trim() ? { instruction: row.instruction.trim() } : {}),
                ...(row.dueDate ? { dueDate: new Date(row.dueDate) } : {}),
                isUrgent: row.isUrgent,
                isBlocking: row.isBlocking,
                isCc: row.isCc,
              })),
              ...(note.trim() ? { comment: note.trim() } : {}),
            }),
            "ارجاع مکاتبه ثبت شد",
          );
          break;
        default:
          break;
      }
    } catch {
      toast.error("خطا در انجام عملیات مکاتبه");
    } finally {
      setSaving(false);
    }
  }

  const canEditDraft = doc.status === "Draft" && permissions.canManage;
  const canDeleteDraft =
    doc.status === "Draft" && roleNames.some((name) => name === "Manager" || name === "Admin");

  async function deleteDraft() {
    setDeleting(true);
    try {
      const result = await remove({ _id: doc._id });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      toast.success("پیش‌نویس مکاتبه حذف شد.");
      setDeleteOpen(false);
      router.push(basePath);
    } catch {
      toast.error("خطا در حذف مکاتبه");
    } finally {
      setDeleting(false);
    }
  }

  if (actions.length === 0 && !canUseAI && !canEditDraft && !canDeleteDraft) return null;

  const primaryAction = actions[0];
  const title = active ? ACTION_LABELS[active] : "";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {canEditDraft && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => router.push(`${basePath}/${doc._id}/edit`)}
          >
            <Pencil className="size-4" aria-hidden="true" />
            ویرایش
          </Button>
        )}
        {canDeleteDraft && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="gap-1.5"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            حذف
          </Button>
        )}
        {canUseAI && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={openAI}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            دستیار هوشمند
          </Button>
        )}

        {actions.map((action) => {
          const Icon = ACTION_ICONS[action];
          return (
            <Button
              key={action}
              type="button"
              variant={
                action === "cancel"
                  ? "destructive"
                  : action === primaryAction
                    ? "default"
                    : "outline"
              }
              size="sm"
              className="gap-1.5"
              onClick={() => openAction(action)}
            >
              <Icon className="size-4" aria-hidden="true" />
              {ACTION_LABELS[action]}
            </Button>
          );
        })}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف پیش‌نویس"
        description="این پیش‌نویس برای همیشه حذف می‌شود. ادامه می‌دهید؟"
        confirmLabel="حذف کن"
        onConfirm={() => void deleteDraft()}
        loading={deleting}
      />

      <Dialog open={active !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent
          dir="rtl"
          className={active === "refer" ? "sm:max-w-2xl" : "sm:max-w-md"}
        >
          <DialogHeader>
            <DialogTitle className="text-moonlight">{title}</DialogTitle>
            <DialogDescription>{active ? DIALOG_DESCRIPTION[active] : ""}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {active === "register" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="correspondence-number">شماره مکاتبه</Label>
                  <Input
                    id="correspondence-number"
                    value={number}
                    onChange={(event) => setNumber(event.target.value)}
                    placeholder="خالی = تولید خودکار"
                    dir="ltr"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>تاریخ ثبت</Label>
                  <JalaliDatePicker
                    date={date ? new Date(date) : undefined}
                    onSelect={(value) => setDate(value ? value.toISOString() : "")}
                    placeholder="امروز"
                  />
                </div>
              </div>
            )}

            {(active === "send" || active === "receive" || active === "complete") && (
              <div className="space-y-1.5">
                <Label htmlFor="action-note">
                  {active === "complete" ? "توضیح تکمیل (اختیاری)" : "یادداشت (اختیاری)"}
                </Label>
                <Textarea
                  id="action-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  placeholder="در صورت نیاز توضیحی بنویسید"
                />
              </div>
            )}

            {active === "cancel" && (
              <div className="space-y-1.5">
                <Label htmlFor="cancel-reason">
                  دلیل لغو <span className="text-ember">*</span>
                </Label>
                <Textarea
                  id="cancel-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  placeholder="دلیل لغو مکاتبه را بنویسید"
                />
              </div>
            )}

            {active === "assign" && (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>واحد مالک</Label>
                    <SearchSelect
                      value={ownerUnitId}
                      onChange={setOwnerUnitId}
                      label="واحد مالک"
                      placeholder="انتخاب واحد"
                      fetcher={fetchUnitOptions}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>مسئول اقدام</Label>
                    <SearchSelect
                      value={assignedToId}
                      onChange={setAssignedToId}
                      label="مسئول اقدام"
                      placeholder="انتخاب کاربر"
                      fetcher={fetchUserOptions}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="assign-comment">یادداشت (اختیاری)</Label>
                  <Textarea
                    id="assign-comment"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={3}
                    placeholder="توضیح تخصیص"
                  />
                </div>
              </div>
            )}

            {active === "refer" && (
              <div className="space-y-4">
                {rows.map((row, index) => (
                  <div
                    key={row.key}
                    className="rounded-xl border border-steel-border/25 bg-white/[0.02] p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <span className="text-caption text-fog/60">
                        مقصد {(index + 1).toLocaleString("fa-IR")}
                      </span>
                      {rows.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="حذف مقصد"
                          className="text-fog/60 hover:text-destructive"
                          onClick={() =>
                            setRows((current) => current.filter((item) => item.key !== row.key))
                          }
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>
                          واحد مقصد <span className="text-ember">*</span>
                        </Label>
                        <SearchSelect
                          value={row.toUnitId}
                          onChange={(value) => updateRow(row.key, { toUnitId: value })}
                          label="واحد مقصد"
                          placeholder="انتخاب واحد"
                          fetcher={fetchUnitOptions}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>کاربر مقصد (اختیاری)</Label>
                        <SearchSelect
                          value={row.toUserId}
                          onChange={(value) => updateRow(row.key, { toUserId: value })}
                          label="کاربر مقصد"
                          placeholder="انتخاب کاربر"
                          fetcher={fetchUserOptions}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>نوع اقدام</Label>
                        <Select
                          value={row.action}
                          onValueChange={(value) => updateRow(row.key, { action: value as string })}
                        >
                          <SelectTrigger className="w-full" dir="rtl">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent dir="rtl">
                            {ROUTING_ACTION.map((action) => (
                              <SelectItem key={action} value={action}>
                                {ROUTING_ACTION_LABELS[action]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>مهلت (اختیاری)</Label>
                        <JalaliDatePicker
                          date={row.dueDate ? new Date(row.dueDate) : undefined}
                          onSelect={(value) =>
                            updateRow(row.key, { dueDate: value ? value.toISOString() : "" })
                          }
                          placeholder="بدون مهلت"
                        />
                      </div>
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <Label htmlFor={`routing-instruction-${row.key}`}>دستور (اختیاری)</Label>
                      <Input
                        id={`routing-instruction-${row.key}`}
                        value={row.instruction}
                        onChange={(event) =>
                          updateRow(row.key, { instruction: event.target.value })
                        }
                        placeholder="اقدام مورد انتظار از مقصد"
                      />
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 text-caption text-fog/80">
                        <Checkbox
                          checked={row.isUrgent}
                          onCheckedChange={(checked) =>
                            updateRow(row.key, { isUrgent: checked === true })
                          }
                        />
                        فوری
                      </label>
                      <label className="flex items-center gap-2 text-caption text-fog/80">
                        <Checkbox
                          checked={row.isBlocking}
                          onCheckedChange={(checked) =>
                            updateRow(row.key, { isBlocking: checked === true })
                          }
                        />
                        مسدودکننده تکمیل
                      </label>
                      <label className="flex items-center gap-2 text-caption text-fog/80">
                        <Checkbox
                          checked={row.isCc}
                          onCheckedChange={(checked) =>
                            updateRow(row.key, { isCc: checked === true })
                          }
                        />
                        فقط اطلاع (رونوشت)
                      </label>
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRows((current) => [...current, newRow()])}
                  className="gap-1.5"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  افزودن مقصد
                </Button>

                <div className="space-y-1.5">
                  <Label htmlFor="refer-comment">یادداشت ارجاع (اختیاری)</Label>
                  <Textarea
                    id="refer-comment"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={2}
                    placeholder="توضیح کلی ارجاع"
                  />
                </div>
              </div>
            )}

            {formError && (
              <p role="alert" className="text-body-sm text-ember">
                {formError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={submitAction}
              disabled={saving}
              variant={active === "cancel" ? "destructive" : "default"}
              className="gap-1.5"
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {title}
            </Button>
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={saving}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={aiOpen} onOpenChange={(open) => !open && !aiLoading && setAiOpen(false)}>
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-moonlight">
              <Sparkles className="size-5 text-electric-iris" aria-hidden="true" />
              دستیار هوشمند مکاتبه
            </DialogTitle>
            <DialogDescription>
              پیشنهادها فقط نمایش داده می‌شوند؛ هیچ تغییری بدون تأیید و اقدام شما اعمال نمی‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void runClassify()}
                disabled={aiLoading}
                className="gap-1.5"
              >
                {aiLoading && aiMode === "classify" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Tags className="size-4" aria-hidden="true" />
                )}
                پیشنهاد دسته‌بندی
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void runSuggestRouting()}
                disabled={aiLoading}
                className="gap-1.5"
              >
                {aiLoading && aiMode === "routing" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Route className="size-4" aria-hidden="true" />
                )}
                پیشنهاد مسیر ارجاع
              </Button>
            </div>

            {aiError && (
              <p role="alert" className="text-body-sm text-ember">
                {aiError}
              </p>
            )}

            {aiMode === "classify" && classification && (
              <div className="space-y-3 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body-sm font-medium text-moonlight">نتیجه دسته‌بندی</span>
                  <span className="text-caption text-fog/60">
                    اطمینان:{" "}
                    {Math.round((classification.confidence ?? 0) * 100).toLocaleString("fa-IR")}٪
                  </span>
                  <span
                    className={
                      classification.applied
                        ? "rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-caption text-emerald-200"
                        : "rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-caption text-amber-200"
                    }
                  >
                    {classification.applied ? "اعمال شد" : "پیشنهاد؛ اعمال نشده"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {classification.type && (
                    <span className="rounded-full border border-steel-border/30 bg-white/[0.03] px-2 py-0.5 text-caption text-fog">
                      نوع:{" "}
                      {TYPE_LABELS[classification.type as keyof typeof TYPE_LABELS] ??
                        classification.type}
                    </span>
                  )}
                  {classification.priority && (
                    <span className="rounded-full border border-steel-border/30 bg-white/[0.03] px-2 py-0.5 text-caption text-fog">
                      اولویت:{" "}
                      {PRIORITY_LABELS[classification.priority as keyof typeof PRIORITY_LABELS] ??
                        classification.priority}
                    </span>
                  )}
                  {classification.confidentiality && (
                    <span className="rounded-full border border-steel-border/30 bg-white/[0.03] px-2 py-0.5 text-caption text-fog">
                      محرمانگی:{" "}
                      {CONFIDENTIALITY_LABELS[
                        classification.confidentiality as keyof typeof CONFIDENTIALITY_LABELS
                      ] ?? classification.confidentiality}
                    </span>
                  )}
                  {(classification.keywords ?? []).map((keyword) => (
                    <span
                      key={keyword}
                      className="rounded-full border border-electric-iris/25 bg-electric-iris/[0.08] px-2 py-0.5 text-caption text-frost-link"
                    >
                      {keyword}
                    </span>
                  ))}
                </div>

                {classification.summary && (
                  <p className="text-body-sm leading-7 text-fog">{classification.summary}</p>
                )}

                {(classification.entities ?? []).length > 0 && (
                  <ul className="space-y-1 text-caption text-fog/70">
                    {classification.entities?.map((entity, index) => (
                      <li key={`${entity.type}-${index}`}>
                        {entity.type}: <span className="text-moonlight">{entity.value}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {!classification.applied && (
                  <div className="space-y-2">
                    <p className="text-caption text-amber-200/80">
                      این پیشنهادها هنوز اعمال نشده‌اند. با تأیید شما روی مکاتبه ثبت می‌شوند.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => void applyClassification()}
                      disabled={applyingAI}
                    >
                      {applyingAI ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="size-4" aria-hidden="true" />
                      )}
                      اعمال پیشنهادها
                    </Button>
                  </div>
                )}
              </div>
            )}

            {aiMode === "routing" && (
              <div className="space-y-2.5">
                {suggestions.length === 0 && !aiLoading ? (
                  <p className="rounded-lg border border-dashed border-steel-border/30 px-4 py-6 text-center text-body-sm text-fog/60">
                    پیشنهادی برای مسیر ارجاع یافت نشد.
                  </p>
                ) : (
                  suggestions.map((suggestion) => (
                    <div
                      key={`${suggestion.unitId}-${suggestion.userId ?? ""}`}
                      className="space-y-2 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-body-sm font-medium text-moonlight">
                            {unitNames[suggestion.unitId] || "واحد پیشنهادی"}
                            {suggestion.userId
                              ? ` · ${userNames[suggestion.userId] || "کاربر پیشنهادی"}`
                              : ""}
                          </p>
                          {suggestion.reason && (
                            <p className="mt-0.5 text-caption leading-6 text-fog/65">
                              {suggestion.reason}
                            </p>
                          )}
                        </div>
                        {typeof suggestion.score === "number" && (
                          <span className="shrink-0 text-caption text-frost-link">
                            امتیاز {suggestion.score.toLocaleString("fa-IR", {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => applySuggestion(suggestion)}
                        disabled={!actions.includes("refer")}
                        className="gap-1.5"
                      >
                        <GitBranch className="size-4" aria-hidden="true" />
                        استفاده در ارجاع
                      </Button>
                      {!actions.includes("refer") && (
                        <p className="text-caption text-fog/50">
                          ارجاع فقط در وضعیت «ثبت‌شده» در دسترس است.
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {aiMode === null && !aiLoading && (
              <p className="rounded-lg border border-dashed border-steel-border/30 px-4 py-6 text-center text-body-sm text-fog/60">
                یکی از گزینه‌ها را انتخاب کنید تا پیشنهادهای هوش مصنوعی نمایش داده شوند.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setAiOpen(false)}
              disabled={aiLoading}
            >
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
