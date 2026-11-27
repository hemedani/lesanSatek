"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, PenLine, X } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  personDisplayName,
  type CorrespondenceSignatureEntry,
} from "@/components/correspondence/document-types";
import { sign } from "@/app/actions/correspondenceSignature/sign";
import { reject } from "@/app/actions/correspondenceSignature/reject";
import { useAuthStore } from "@/stores/authStore";
import { getEffectiveFeatures } from "@/lib/features";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { formatJalaliDateTime } from "@/lib/correspondence-format";
import {
  SIGNATURE_ROLE_LABELS,
  SIGNATURE_STATUS_LABELS,
  SIGNATURE_STATUS_TONES,
  TONE_CLASSES,
  type SignatureRole,
  type SignatureStatus,
} from "@/lib/correspondence-labels";
import { permissionsFromUser } from "@/lib/correspondence-state";
import { cn } from "@/lib/utils";

interface SignaturePanelProps {
  signatures?: CorrespondenceSignatureEntry[];
}

type SignatureMode = "sign" | "reject";

export function CorrespondenceSignaturePanel({ signatures }: SignaturePanelProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const activeRoleId = useAuthStore((state) => state.activeRoleId);

  const permissions = permissionsFromUser({
    roleNames: user?.roles?.map((role) => role.name) ?? [],
    features: getEffectiveFeatures(user, activeRoleId),
  });

  const [active, setActive] = useState<CorrespondenceSignatureEntry | null>(null);
  const [mode, setMode] = useState<SignatureMode>("sign");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  if (!signatures || signatures.length === 0) return null;

  const ordered = [...signatures].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const pending = ordered.filter((signature) => signature.status === "pending");
  const isMine = (signature: CorrespondenceSignatureEntry) =>
    Boolean(user?._id && signature.user?._id === user._id);

  const openDialog = (signature: CorrespondenceSignatureEntry, nextMode: SignatureMode) => {
    setActive(signature);
    setMode(nextMode);
    setComment("");
  };

  const closeDialog = () => {
    if (saving) return;
    setActive(null);
    setComment("");
  };

  const submit = async () => {
    if (!active?._id) return;
    setSaving(true);
    try {
      const result =
        mode === "sign"
          ? await sign({
              _id: active._id,
              ...(comment.trim() ? { comment: comment.trim() } : {}),
            })
          : await reject({
              _id: active._id,
              ...(comment.trim() ? { comment: comment.trim() } : {}),
            });

      if (result.success) {
        toast.success(mode === "sign" ? "امضای مکاتبه ثبت شد." : "امضای مکاتبه رد شد.");
        setActive(null);
        setComment("");
        router.refresh();
        return;
      }

      toast.error(mapCorrespondenceError(result.body?.message));
    } catch {
      toast.error("خطا در ثبت امضا");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card variant="glass">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between gap-2 text-body font-semibold text-moonlight">
            <span className="flex items-center gap-2">
              <PenLine className="size-4 text-frost-link" aria-hidden="true" />
              امضاها
            </span>
            {pending.length > 0 && (
              <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-300">
                {pending.length.toLocaleString("fa-IR")} در انتظار
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {ordered.map((signature) => {
            const role = signature.role
              ? SIGNATURE_ROLE_LABELS[signature.role as SignatureRole] ?? signature.role
              : "امضا";
            const status = signature.status
              ? SIGNATURE_STATUS_LABELS[signature.status as SignatureStatus] ?? signature.status
              : "";
            const tone = signature.status
              ? SIGNATURE_STATUS_TONES[signature.status as SignatureStatus] ?? "fog"
              : "fog";
            const mine = isMine(signature);
            const canAct = signature.status === "pending" && mine && permissions.canSign;

            return (
              <div
                key={signature._id}
                className="space-y-2 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-body-sm font-medium text-moonlight">
                      {signature.user ? personDisplayName(signature.user) : "امضاکننده"}
                      {mine && <span className="ms-1.5 text-caption text-frost-link">(شما)</span>}
                    </p>
                    <p className="text-caption text-fog/55">
                      {role}
                      {signature.unit?.name ? ` · ${signature.unit.name}` : ""}
                      {signature.signedAt ? ` · ${formatJalaliDateTime(signature.signedAt)}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("text-[10px]", TONE_CLASSES[tone])}
                  >
                    {status}
                  </Badge>
                </div>

                {signature.comment && (
                  <p className="text-caption leading-6 text-fog/70">{signature.comment}</p>
                )}

                {signature.status === "pending" && !mine && (
                  <p className="text-caption text-fog/50">در انتظار اقدام این امضاکننده.</p>
                )}

                {canAct && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => openDialog(signature, "sign")}
                    >
                      <Check className="size-4" aria-hidden="true" />
                      امضا
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 text-rose-300"
                      onClick={() => openDialog(signature, "reject")}
                    >
                      <X className="size-4" aria-hidden="true" />
                      رد امضا
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Dialog open={active !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent dir="rtl" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-moonlight">
              {mode === "sign" ? "ثبت امضا" : "رد امضا"}
            </DialogTitle>
            <DialogDescription>
              {mode === "sign"
                ? "با ثبت امضا، این مرحله از گردش کار تکمیل می‌شود."
                : "دلیل رد امضا را برای ثبت در گردش کار وارد کنید."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5">
            <Label htmlFor="signature-comment">توضیح (اختیاری)</Label>
            <Textarea
              id="signature-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={4}
              placeholder="توضیح امضا"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={() => void submit()}
              disabled={saving}
              variant={mode === "reject" ? "destructive" : "default"}
              className="gap-1.5"
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : mode === "sign" ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <X className="size-4" aria-hidden="true" />
              )}
              {mode === "sign" ? "ثبت امضا" : "رد امضا"}
            </Button>
            <Button type="button" variant="ghost" onClick={closeDialog} disabled={saving}>
              انصراف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
