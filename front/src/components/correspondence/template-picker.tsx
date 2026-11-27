"use client";

import { useEffect, useState } from "react";
import { FileStack, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { gets as getTemplates } from "@/app/actions/correspondenceTemplate/gets";
import { renderPreview } from "@/app/actions/correspondenceTemplate/renderPreview";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { DIRECTION_LABELS, TYPE_LABELS } from "@/lib/correspondence-labels";
import { sanitizeHtml } from "@/lib/sanitize-html";
import { cn } from "@/lib/utils";

interface TemplateVariable {
  key: string;
  label?: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  source?: string;
}

interface TemplateOption {
  _id: string;
  name?: string;
  description?: string;
  subjectTemplate?: string;
  bodyTemplate?: string;
  direction?: string;
  type?: string;
  defaultPriority?: string;
  defaultConfidentiality?: string;
  variables?: TemplateVariable[];
}

interface RenderPreviewResult {
  subject?: string;
  body?: string;
  missing?: string[];
}

export interface TemplateApplyPayload {
  templateId: string;
  subject: string;
  content: string;
  direction?: string;
  type?: string;
  priority?: string;
  confidentiality?: string;
}

interface TemplatePickerProps {
  organizationId?: string | null;
  direction?: string;
  disabled?: boolean;
  onApply: (payload: TemplateApplyPayload) => void;
}

function variableDefault(variable: TemplateVariable): string {
  return variable.defaultValue ?? "";
}

export function TemplatePicker({
  organizationId,
  direction,
  disabled = false,
  onApply,
}: TemplatePickerProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [selected, setSelected] = useState<TemplateOption | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<RenderPreviewResult | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const load = async () => {
      if (!organizationId) {
        setTemplates([]);
        return;
      }
      setLoading(true);
      try {
        const result = await getTemplates({
          organizationId,
          isActive: true,
          page: 1,
          limit: 100,
          ...(direction ? { direction: direction as "incoming" | "outgoing" | "internal" } : {}),
        });
        if (cancelled) return;
        if (result.success) {
          setTemplates(Array.isArray(result.body) ? (result.body as TemplateOption[]) : []);
        } else {
          toast.error(mapCorrespondenceError(result.body?.message));
        }
      } catch {
        if (!cancelled) toast.error("خطا در دریافت قالب‌های مکاتبه");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, organizationId, direction]);

  const reset = () => {
    setSelected(null);
    setValues({});
    setPreview(null);
    setMissing([]);
  };

  const selectTemplate = async (template: TemplateOption) => {
    setSelected(template);
    const initialValues: Record<string, string> = {};
    for (const variable of template.variables ?? []) {
      initialValues[variable.key] = variableDefault(variable);
    }
    setValues(initialValues);
    setPreview(null);
    setMissing([]);
    await render(template, initialValues);
  };

  const render = async (template = selected, nextValues = values) => {
    if (!template) return;
    setRendering(true);
    try {
      const result = await renderPreview({ _id: template._id, values: nextValues });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      const body = (result.body ?? {}) as RenderPreviewResult;
      setPreview(body);
      setMissing(body.missing ?? []);
    } catch {
      toast.error("خطا در پیش‌نمایش قالب");
    } finally {
      setRendering(false);
    }
  };

  const applyTemplate = async () => {
    if (!selected) return;
    setRendering(true);
    try {
      const result = await renderPreview({ _id: selected._id, values });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      const body = (result.body ?? {}) as RenderPreviewResult;
      const missingKeys = body.missing ?? [];
      setMissing(missingKeys);
      if (missingKeys.length > 0) {
        toast.error("مقدار متغیرهای الزامی قالب را کامل کنید.");
        return;
      }

      onApply({
        templateId: selected._id,
        subject: body.subject ?? "",
        content: sanitizeHtml(body.body ?? ""),
        ...(selected.direction ? { direction: selected.direction } : {}),
        ...(selected.type ? { type: selected.type } : {}),
        ...(selected.defaultPriority ? { priority: selected.defaultPriority } : {}),
        ...(selected.defaultConfidentiality
          ? { confidentiality: selected.defaultConfidentiality }
          : {}),
      });
      toast.success("قالب روی مکاتبه اعمال شد.");
      setOpen(false);
      reset();
    } catch {
      toast.error("خطا در اعمال قالب مکاتبه");
    } finally {
      setRendering(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        disabled={disabled || !organizationId}
        className="gap-2"
      >
        <FileStack className="size-4" aria-hidden="true" />
        انتخاب قالب
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-moonlight">قالب‌های مکاتبه</DialogTitle>
            <DialogDescription>
              یک قالب انتخاب کنید، متغیرها را تکمیل و پیش‌نمایش را بررسی کنید. قالب فقط با
              تأیید شما اعمال می‌شود.
            </DialogDescription>
          </DialogHeader>

          {selected ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 rounded-lg border border-steel-border/25 bg-white/[0.025] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-body-sm font-medium text-moonlight">
                    {selected.name || "قالب مکاتبه"}
                  </p>
                  {selected.description && (
                    <p className="mt-0.5 text-caption text-fog/60">{selected.description}</p>
                  )}
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={reset}>
                  تغییر قالب
                </Button>
              </div>

              {(selected.variables ?? []).length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(selected.variables ?? []).map((variable) => {
                    const id = `template-variable-${variable.key}`;
                    return (
                      <div key={variable.key} className="space-y-1.5">
                        <Label htmlFor={id}>
                          {variable.label || variable.key}
                          {variable.required && <span className="text-ember"> *</span>}
                        </Label>
                        <Input
                          id={id}
                          value={values[variable.key] ?? ""}
                          onChange={(event) => {
                            const next = { ...values, [variable.key]: event.target.value };
                            setValues(next);
                            setMissing((current) =>
                              current.filter((key) => key !== variable.key),
                            );
                          }}
                          onBlur={() => void render()}
                          placeholder={variable.label || variable.key}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {missing.length > 0 && (
                <p role="alert" className="text-body-sm text-ember">
                  متغیرهای الزامی تکمیل‌نشده: {missing.join("، ")}
                </p>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-sm font-medium text-moonlight">پیش‌نمایش</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void render()}
                    disabled={rendering}
                    className="gap-1.5"
                  >
                    {rendering ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="size-4" aria-hidden="true" />
                    )}
                    به‌روزرسانی
                  </Button>
                </div>
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-steel-border/30 bg-white/[0.015] p-3">
                  {rendering && !preview ? (
                    <p className="flex items-center gap-2 text-body-sm text-fog/60">
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      در حال آماده‌سازی پیش‌نمایش...
                    </p>
                  ) : preview ? (
                    <>
                      <p className="text-body-sm font-semibold text-glacier">
                        {preview.subject || "بدون موضوع"}
                      </p>
                      <div
                        dir="rtl"
                        className={cn(
                          "space-y-2 text-body-sm leading-7 text-fog",
                          "[&_p]:mb-2 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5",
                        )}
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(preview.body ?? "") }}
                      />
                    </>
                  ) : (
                    <p className="text-body-sm text-fog/60">پیش‌نمایشی موجود نیست.</p>
                  )}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => void applyTemplate()}
                  disabled={rendering}
                  className="gap-2"
                >
                  {rendering ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="size-4" aria-hidden="true" />
                  )}
                  اعمال قالب
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  انصراف
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-2">
              {loading ? (
                <p className="flex items-center gap-2 py-6 text-body-sm text-fog/60">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  در حال دریافت قالب‌ها...
                </p>
              ) : templates.length === 0 ? (
                <p className="rounded-lg border border-dashed border-steel-border/30 px-4 py-8 text-center text-body-sm text-fog/60">
                  قالب فعالی برای این سازمان ثبت نشده است.
                </p>
              ) : (
                <ul className="max-h-80 space-y-2 overflow-y-auto pe-1">
                  {templates.map((template) => (
                    <li key={template._id}>
                      <button
                        type="button"
                        onClick={() => void selectTemplate(template)}
                        className="w-full rounded-lg border border-steel-border/25 bg-white/[0.02] px-3 py-2.5 text-start transition hover:border-electric-iris/40 hover:bg-electric-iris/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                      >
                        <span className="flex flex-wrap items-center gap-2 text-body-sm font-medium text-moonlight">
                          {template.name || "قالب مکاتبه"}
                          {template.direction && (
                            <span className="text-caption font-normal text-fog/55">
                              {DIRECTION_LABELS[template.direction as keyof typeof DIRECTION_LABELS] ??
                                template.direction}
                            </span>
                          )}
                          {template.type && (
                            <span className="text-caption font-normal text-fog/55">
                              {TYPE_LABELS[template.type as keyof typeof TYPE_LABELS] ??
                                template.type}
                            </span>
                          )}
                        </span>
                        {template.description && (
                          <span className="mt-1 block text-caption text-fog/60">
                            {template.description}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
