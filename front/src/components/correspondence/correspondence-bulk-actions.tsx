"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, CheckCheck, Loader2, UserPlus, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchSelect } from "@/components/form/form-search-select";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { bulkAction } from "@/app/actions/correspondence/bulkAction";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { fetchUnitOptions, fetchUserOptions } from "@/lib/correspondence-pickers";
import { permissionsFromUser } from "@/lib/correspondence-state";
import { getEffectiveFeatures } from "@/lib/features";
import { useAuthStore } from "@/stores/authStore";

interface CorrespondenceBulkActionsProps {
  selectedIds: string[];
  onDone: () => void;
}

type BulkActionKind = "archive" | "cancel" | "assign" | "read";

export function CorrespondenceBulkActions({ selectedIds, onDone }: CorrespondenceBulkActionsProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const activeRoleId = useAuthStore((state) => state.activeRoleId);
  const permissions = permissionsFromUser({
    roleNames: user?.roles?.map((role) => role.name) ?? [],
    features: getEffectiveFeatures(user, activeRoleId),
  });

  const [running, setRunning] = useState(false);
  const [dialog, setDialog] = useState<"cancel" | "assign" | null>(null);
  const [reason, setReason] = useState("");
  const [ownerUnitId, setOwnerUnitId] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");

  const count = selectedIds.length;
  if (count === 0) return null;

  async function run(
    action: BulkActionKind,
    payload?: { ownerUnitId?: string; assignedToId?: string; reason?: string; comment?: string },
  ) {
    setRunning(true);
    try {
      const result = await bulkAction({
        _ids: selectedIds,
        action,
        ...(payload ? { payload } : {}),
      });

      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }

      const succeeded = Array.isArray(result.body?.succeeded) ? result.body.succeeded.length : 0;
      const failed = Array.isArray(result.body?.failed)
        ? (result.body.failed as { _id?: string; error?: string }[])
        : [];

      if (failed.length === 0) {
        toast.success(`${succeeded.toLocaleString("fa-IR")} مکاتبه با موفقیت به‌روزرسانی شد.`);
      } else {
        toast.success(`${succeeded.toLocaleString("fa-IR")} مکاتبه انجام شد.`);
        toast.error(
          `${failed.length.toLocaleString("fa-IR")} مکاتبه ناموفق بود: ${mapCorrespondenceError(
            failed[0]?.error,
          )}`,
        );
      }

      setDialog(null);
      setReason("");
      setOwnerUnitId("");
      setAssignedToId("");
      setNote("");
      onDone();
      router.refresh();
    } catch {
      toast.error("خطا در انجام عملیات گروهی مکاتبات");
    } finally {
      setRunning(false);
    }
  }

  async function handleArchive() {
    const confirmed = await confirmDialog({
      title: "بایگانی مکاتبات انتخاب‌شده",
      description: `${count.toLocaleString("fa-IR")} مکاتبه بایگانی می‌شود و دیگر قابل ویرایش نخواهد بود.`,
      confirmLabel: "بایگانی",
      variant: "destructive",
    });
    if (confirmed) await run("archive");
  }

  async function submitDialog() {
    setFormError("");
    if (dialog === "cancel") {
      if (!reason.trim()) {
        setFormError("دلیل لغو را وارد کنید.");
        return;
      }
      await run("cancel", { reason: reason.trim() });
      return;
    }
    if (dialog === "assign") {
      if (!ownerUnitId && !assignedToId) {
        setFormError("واحد مالک یا مسئول اقدام را تعیین کنید.");
        return;
      }
      await run("assign", {
        ...(ownerUnitId ? { ownerUnitId } : {}),
        ...(assignedToId ? { assignedToId } : {}),
        ...(note.trim() ? { comment: note.trim() } : {}),
      });
    }
  }

  return (
    <>
      <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-electric-iris/25 bg-midnight-ink/85 px-3 py-2 backdrop-blur-md">
        <span className="text-body-sm text-frost-link">
          {count.toLocaleString("fa-IR")} مکاتبه انتخاب شده
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={running}
            onClick={() => run("read")}
            className="gap-1.5"
          >
            <CheckCheck className="size-4" aria-hidden="true" />
            خوانده‌شده
          </Button>

          {permissions.canArchive && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={running}
                onClick={handleArchive}
                className="gap-1.5"
              >
                <Archive className="size-4" aria-hidden="true" />
                بایگانی
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={running}
                onClick={() => {
                  setFormError("");
                  setReason("");
                  setDialog("cancel");
                }}
                className="gap-1.5 text-rose-300 hover:text-rose-200"
              >
                <XCircle className="size-4" aria-hidden="true" />
                لغو
              </Button>
            </>
          )}

          {permissions.canManage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={running}
              onClick={() => {
                setFormError("");
                setOwnerUnitId("");
                setAssignedToId("");
                setNote("");
                setDialog("assign");
              }}
              className="gap-1.5"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              تخصیص
            </Button>
          )}
        </div>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && !running && setDialog(null)}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-moonlight">
              {dialog === "cancel" ? "لغو مکاتبات انتخاب‌شده" : "تخصیص مکاتبات انتخاب‌شده"}
            </DialogTitle>
            <DialogDescription>
              {dialog === "cancel"
                ? "دلیل لغو برای همه مکاتبات انتخاب‌شده ثبت می‌شود."
                : "واحد مالک یا مسئول اقدام را برای مکاتبات انتخاب‌شده تعیین کنید."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {dialog === "cancel" ? (
              <div className="space-y-1.5">
                <Label htmlFor="bulk-cancel-reason">
                  دلیل لغو <span className="text-ember">*</span>
                </Label>
                <Textarea
                  id="bulk-cancel-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={3}
                  placeholder="دلیل لغو را بنویسید"
                />
              </div>
            ) : (
              <>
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
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-assign-note">یادداشت (اختیاری)</Label>
                  <Textarea
                    id="bulk-assign-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={2}
                    placeholder="توضیح تخصیص"
                  />
                </div>
              </>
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
              variant={dialog === "cancel" ? "destructive" : "default"}
              onClick={submitDialog}
              disabled={running}
              className="gap-1.5"
            >
              {running && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {dialog === "cancel" ? "لغو مکاتبات" : "تخصیص"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDialog(null)}
              disabled={running}
            >
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
