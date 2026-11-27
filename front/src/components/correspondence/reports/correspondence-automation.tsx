"use client";

import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { runAutomation } from "@/app/actions/correspondence/runAutomation";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";

interface AutomationResult {
  dueSoon?: number;
  overdue?: number;
  unclassified?: number;
  scheduledRules?: number;
  notificationsCreated?: number;
}

export function CorrespondenceAutomation({ organizationId }: { organizationId: string }) {
  const [dueSoonDays, setDueSoonDays] = useState("3");
  const [running, setRunning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<AutomationResult | null>(null);

  const requestRun = () => {
    const days = Number(dueSoonDays);
    if (!Number.isFinite(days) || days < 0) {
      toast.error("تعداد روز باید یک عدد معتبر باشد.");
      return;
    }
    setConfirmOpen(true);
  };

  const run = async () => {
    const days = Number(dueSoonDays);
    setConfirmOpen(false);
    setRunning(true);
    try {
      const response = await runAutomation({ organizationId, dueSoonDays: days });
      if (!response.success) {
        toast.error(mapCorrespondenceError(response.body?.message));
        return;
      }
      setResult((response.body ?? {}) as AutomationResult);
      toast.success("اجرای خودکارسازی به پایان رسید.");
    } catch {
      toast.error("خطا در اجرای خودکارسازی");
    } finally {
      setRunning(false);
    }
  };

  const items: { label: string; value: number | undefined }[] = [
    { label: "نزدیک سررسید", value: result?.dueSoon },
    { label: "معوق", value: result?.overdue },
    { label: "طبقه‌بندی‌نشده", value: result?.unclassified },
    { label: "قواعد زمان‌بندی‌شده", value: result?.scheduledRules },
    { label: "اطلاع‌رسانی‌های ایجادشده", value: result?.notificationsCreated },
  ];

  return (
    <Card variant="glass">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-medium text-frost-link">اجرای خودکارسازی</CardTitle>
        <p className="text-body-sm text-fog/60">
          قواعد زمان‌بندی‌شده، سررسیدها و اطلاع‌رسانی‌ها را به‌صورت دستی اجرا کنید.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-36 space-y-1.5">
            <Label htmlFor="automation-due-days">آستانه نزدیک سررسید (روز)</Label>
            <Input
              id="automation-due-days"
              type="number"
              min={0}
              value={dueSoonDays}
              onChange={(event) => setDueSoonDays(event.target.value)}
            />
          </div>
          <Button type="button" onClick={requestRun} disabled={running} className="gap-2">
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
            اجرای خودکارسازی
          </Button>
        </div>

        {result && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {items.map((item) => (
              <div key={item.label} className="rounded-xl border border-steel-border/25 bg-white/[0.02] p-3">
                <p className="text-caption text-fog/55">{item.label}</p>
                <p className="mt-1 text-body font-semibold text-moonlight">
                  {(item.value ?? 0).toLocaleString("fa-IR")}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="اجرای خودکارسازی"
        description="با اجرای این عملیات، اطلاع‌رسانی‌های جدید ایجاد و قواعد زمان‌بندی‌شده ارزیابی می‌شوند. ادامه می‌دهید؟"
        confirmLabel="اجرا کن"
        variant="default"
        onConfirm={() => void run()}
        loading={running}
      />
    </Card>
  );
}
