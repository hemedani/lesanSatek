"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { FormInput } from "@/components/form/form-input";
import { FormTextarea } from "@/components/form/form-textarea";
import { FormSelect } from "@/components/form/form-select";
import { FormJalaliDatePicker } from "@/components/form/form-jalali-date-picker";
import { HelpLauncher } from "@/components/help/help-launcher";
import { DocumentEditor } from "@/components/correspondence/document-editor";
import { update } from "@/app/actions/correspondence/update";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import {
  CONFIDENTIALITY_LABELS,
  PRIORITY_LABELS,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";
import type { CorrespondenceDocument } from "@/components/correspondence/document-types";

const schema = z.object({
  subject: z.string().min(1, "موضوع الزامی است"),
  summary: z.string().optional(),
  content: z.string().optional(),
  type: z.string().min(1, "نوع مکاتبه الزامی است"),
  priority: z.string().min(1, "اولویت الزامی است"),
  confidentiality: z.string().min(1, "محرمانگی الزامی است"),
  keywords: z.string().optional(),
  referenceNumber: z.string().optional(),
  dueDate: z.date().optional().nullable(),
});

type EditValues = z.infer<typeof schema>;

interface CorrespondenceEditProps {
  doc: CorrespondenceDocument;
  basePath: string;
  backLabel: string;
}

function toDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function CorrespondenceEdit({ doc, basePath, backLabel }: CorrespondenceEditProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const form = useForm<EditValues>({
    resolver: zodV4Resolver(schema),
    defaultValues: {
      subject: doc.subject ?? "",
      summary: doc.summary ?? "",
      content: doc.content ?? "",
      type: doc.type ?? "Letter",
      priority: doc.priority ?? "Normal",
      confidentiality: doc.confidentiality ?? "Public",
      keywords: Array.isArray(doc.keywords) ? doc.keywords.join("، ") : (doc.keywords ?? ""),
      referenceNumber: doc.referenceNumber ?? "",
      dueDate: toDate(doc.dueDate),
    },
  });

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    setFormError("");
    try {
      const keywordList = (values.keywords ?? "")
        .split(/[،,]/)
        .map((item) => item.trim())
        .filter(Boolean);

      const result = await update({
        _id: doc._id,
        subject: values.subject.trim(),
        summary: values.summary?.trim() ?? "",
        content: values.content ?? "",
        type: values.type as never,
        priority: values.priority as never,
        confidentiality: values.confidentiality as never,
        keywords: keywordList,
        referenceNumber: values.referenceNumber?.trim() ?? "",
        dueDate: values.dueDate ?? undefined,
      });

      if (!result.success) {
        const message = mapCorrespondenceError(result.body?.message);
        setFormError(message);
        toast.error(message);
        return;
      }

      toast.success("پیش‌نویس مکاتبه به‌روزرسانی شد.");
      router.push(`${basePath}/${doc._id}`);
    } catch {
      setFormError("خطا در ذخیره مکاتبه");
    } finally {
      setSaving(false);
    }
  });

  return (
    <div className="space-y-6">
      <PageHeader title="ویرایش پیش‌نویس" description={`اصلاح پیش‌نویس «${doc.subject ?? ""}»`}>
        <HelpLauncher topicId="correspondence-lifecycle" tooltip="راهنمای گردش مکاتبه" />
      </PageHeader>

      <Form {...form}>
        <form onSubmit={submit} className="space-y-5">
        <Card variant="glass">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium text-frost-link">اطلاعات اصلی</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormInput control={form.control} name="subject" label="موضوع" required />
            </div>
            <FormSelect
              control={form.control}
              name="type"
              label="نوع مکاتبه"
              placeholder="انتخاب نوع"
              options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <FormSelect
              control={form.control}
              name="priority"
              label="اولویت"
              placeholder="انتخاب اولویت"
              options={Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }))}
            />
            <FormSelect
              control={form.control}
              name="confidentiality"
              label="محرمانگی"
              placeholder="انتخاب سطح"
              options={Object.entries(CONFIDENTIALITY_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <FormInput
              control={form.control}
              name="referenceNumber"
              label="شماره نامه مرجع"
              placeholder="اختیاری"
            />
            <div className="sm:col-span-2">
              <FormJalaliDatePicker control={form.control} name="dueDate" label="سررسید رسیدگی" />
            </div>
            <div className="sm:col-span-2">
              <FormTextarea control={form.control} name="summary" label="خلاصه" rows={2} />
            </div>
            <div className="sm:col-span-2">
              <FormInput
                control={form.control}
                name="keywords"
                label="کلیدواژه‌ها"
                placeholder="با ویرگول جدا کنید"
              />
            </div>
          </CardContent>
        </Card>

        <Card variant="glass">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium text-frost-link">متن مکاتبه</CardTitle>
          </CardHeader>
          <CardContent>
            <Controller
              control={form.control}
              name="content"
              render={({ field }) => (
                <DocumentEditor
                  id="correspondence-edit-content"
                  value={field.value ?? ""}
                  onChange={field.onChange}
                  disabled={saving}
                />
              )}
            />
          </CardContent>
        </Card>

        {formError && (
          <p className="text-body-sm text-ember" role="alert">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push(`${basePath}/${doc._id}`)}
            disabled={saving}
          >
            انصراف
          </Button>
          <Button type="submit" disabled={saving} className="gap-1.5">
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            ذخیره تغییرات
          </Button>
        </div>
        <p className="text-end text-caption text-fog/50">بازگشت به {backLabel}</p>
        </form>
      </Form>
    </div>
  );
}
