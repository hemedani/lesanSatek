"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { Copy, FileText, Loader2, Pencil, Plus, Power, Trash2, X } from "lucide-react";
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
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { FormInput } from "@/components/form/form-input";
import { FormSelect } from "@/components/form/form-select";
import { FormTextarea } from "@/components/form/form-textarea";
import { Switch } from "@/components/ui/switch";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { add } from "@/app/actions/correspondenceTemplate/add";
import { update } from "@/app/actions/correspondenceTemplate/update";
import { updateRelations } from "@/app/actions/correspondenceTemplate/updateRelations";
import { remove } from "@/app/actions/correspondenceTemplate/remove";
import { activate } from "@/app/actions/correspondenceTemplate/activate";
import { duplicate } from "@/app/actions/correspondenceTemplate/duplicate";
import { renderPreview } from "@/app/actions/correspondenceTemplate/renderPreview";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  CONFIDENTIALITY,
  CONFIDENTIALITY_LABELS,
  DIRECTION,
  DIRECTION_LABELS,
  PRIORITY,
  PRIORITY_LABELS,
  TEMPLATE_VARIABLE_TYPE,
  TEMPLATE_VARIABLE_TYPE_LABELS,
  TYPE,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";
import { cn } from "@/lib/utils";

export interface TemplateManagerItem {
  _id: string;
  name?: string;
  enName?: string;
  description?: string;
  subjectTemplate?: string;
  bodyTemplate?: string;
  direction?: string;
  type?: string;
  defaultPriority?: string;
  defaultConfidentiality?: string;
  variables?: {
    key?: string;
    label?: string;
    type?: string;
    required?: boolean;
    defaultValue?: string;
    source?: string;
  }[];
  isActive?: boolean;
  version?: number;
  organization?: { _id?: string; name?: string };
  category?: { _id?: string; name?: string };
}

export interface TemplateManagerOption {
  _id: string;
  name?: string;
  organizationId?: string;
}

interface TemplateManagerProps {
  templates: TemplateManagerItem[];
  organizations: TemplateManagerOption[];
  categories: TemplateManagerOption[];
}

const variableSchema = z.object({
  key: z.string().min(1, "کلید متغیر الزامی است"),
  label: z.string().min(1, "برچسب متغیر الزامی است"),
  type: z.enum(TEMPLATE_VARIABLE_TYPE),
  required: z.boolean(),
  defaultValue: z.string(),
  source: z.string(),
});

const schema = z.object({
  organizationId: z.string().min(1, "سازمان را انتخاب کنید"),
  name: z.string().min(1, "نام قالب الزامی است"),
  enName: z.string(),
  description: z.string(),
  subjectTemplate: z.string().min(1, "قالب موضوع الزامی است"),
  bodyTemplate: z.string().min(1, "قالب متن الزامی است"),
  direction: z.enum(DIRECTION),
  type: z.enum(TYPE),
  defaultPriority: z.enum(PRIORITY),
  defaultConfidentiality: z.enum(CONFIDENTIALITY),
  categoryId: z.string(),
  variables: z.array(variableSchema),
});

type TemplateFormValues = z.infer<typeof schema>;

const EMPTY_VALUES: TemplateFormValues = {
  organizationId: "",
  name: "",
  enName: "",
  description: "",
  subjectTemplate: "",
  bodyTemplate: "",
  direction: "outgoing",
  type: "letter",
  defaultPriority: "Normal",
  defaultConfidentiality: "Internal",
  categoryId: "none",
  variables: [],
};

function renderLocal(text: string, variables: TemplateFormValues["variables"]): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey).trim();
    const variable = variables.find((item) => item.key === key);
    return variable?.defaultValue || match;
  });
}

export function TemplateManager({ templates, organizations, categories }: TemplateManagerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TemplateManagerItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [serverPreview, setServerPreview] = useState<{ subject?: string; body?: string } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const form = useForm<TemplateFormValues>({
    resolver: zodV4Resolver(schema),
    defaultValues: EMPTY_VALUES,
  });

  const { fields, append, remove: removeVariable } = useFieldArray({
    control: form.control,
    name: "variables",
  });

  const organizationId = useWatch({ control: form.control, name: "organizationId" });
  const subjectTemplate = useWatch({ control: form.control, name: "subjectTemplate" });
  const bodyTemplate = useWatch({ control: form.control, name: "bodyTemplate" });
  const variables = useWatch({ control: form.control, name: "variables" });

  const filteredCategories = categories.filter(
    (category) => !organizationId || category.organizationId === organizationId,
  );

  const runServerPreview = async () => {
    if (!editing) return;
    const values = Object.fromEntries(
      (form.getValues("variables") ?? [])
        .filter((variable) => variable.key.trim())
        .map((variable) => [variable.key.trim(), variable.defaultValue]),
    );
    setPreviewLoading(true);
    try {
      const result = await renderPreview({ _id: editing._id, values });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      setServerPreview({
        subject: String(result.body?.subject ?? ""),
        body: String(result.body?.body ?? ""),
      });
    } catch {
      toast.error("خطا در پیش‌نمایش سرور");
    } finally {
      setPreviewLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setServerPreview(null);
    form.reset({
      ...EMPTY_VALUES,
      organizationId: organizations[0]?._id ?? "",
    });
    setOpen(true);
  };

  const openEdit = (template: TemplateManagerItem) => {
    setEditing(template);
    setServerPreview(null);
    form.reset({
      organizationId: template.organization?._id ?? organizations[0]?._id ?? "",
      name: template.name ?? "",
      enName: template.enName ?? "",
      description: template.description ?? "",
      subjectTemplate: template.subjectTemplate ?? "",
      bodyTemplate: template.bodyTemplate ?? "",
      direction: (template.direction as TemplateFormValues["direction"]) ?? "outgoing",
      type: (template.type as TemplateFormValues["type"]) ?? "letter",
      defaultPriority: (template.defaultPriority as TemplateFormValues["defaultPriority"]) ?? "Normal",
      defaultConfidentiality:
        (template.defaultConfidentiality as TemplateFormValues["defaultConfidentiality"]) ?? "Internal",
      categoryId: template.category?._id ?? "none",
      variables: (template.variables ?? []).map((variable) => ({
        key: variable.key ?? "",
        label: variable.label ?? "",
        type: (variable.type as TemplateFormValues["variables"][number]["type"]) ?? "text",
        required: Boolean(variable.required),
        defaultValue: variable.defaultValue ?? "",
        source: variable.source ?? "",
      })),
    });
    setOpen(true);
  };

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        ...(values.enName.trim() ? { enName: values.enName.trim() } : {}),
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
        subjectTemplate: values.subjectTemplate,
        bodyTemplate: values.bodyTemplate,
        direction: values.direction,
        type: values.type,
        defaultPriority: values.defaultPriority,
        defaultConfidentiality: values.defaultConfidentiality,
        variables: values.variables.map((variable) => ({
          key: variable.key.trim(),
          label: variable.label.trim(),
          type: variable.type,
          required: variable.required,
          ...(variable.defaultValue.trim() ? { defaultValue: variable.defaultValue } : {}),
          ...(variable.source.trim() ? { source: variable.source.trim() } : {}),
        })),
      };

      const result = editing
        ? await update({
            _id: editing._id,
            ...payload,
          })
        : await add({
            ...payload,
            organizationId: values.organizationId,
            ...(values.categoryId !== "none" ? { categoryId: values.categoryId } : {}),
          });

      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }

      if (editing && (editing.category?._id ?? "") !== values.categoryId) {
        const relationResult = await updateRelations({
          _id: editing._id,
          categoryId: values.categoryId !== "none" ? values.categoryId : (null as unknown as string),
        });
        if (!relationResult.success) {
          toast.error(mapCorrespondenceError(relationResult.body?.message));
          return;
        }
      }

      toast.success(editing ? "قالب به‌روزرسانی شد." : "قالب ایجاد شد.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("خطا در ذخیره قالب مکاتبه");
    } finally {
      setSaving(false);
    }
  });

  const toggleActive = async (template: TemplateManagerItem) => {
    setBusyId(template._id);
    try {
      const result = await activate({ _id: template._id, active: !template.isActive });
      if (result.success) {
        toast.success(template.isActive ? "قالب غیرفعال شد." : "قالب فعال شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در تغییر وضعیت قالب");
    } finally {
      setBusyId(null);
    }
  };

  const duplicateTemplate = async (template: TemplateManagerItem) => {
    setBusyId(template._id);
    try {
      const result = await duplicate({ _id: template._id });
      if (result.success) {
        toast.success("قالب تکثیر شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در تکثیر قالب");
    } finally {
      setBusyId(null);
    }
  };

  const deleteTemplate = async (template: TemplateManagerItem) => {
    const confirmed = await confirmDialog({
      title: "حذف قالب مکاتبه",
      description: `قالب «${template.name || "بدون نام"}» حذف می‌شود. این اقدام قابل بازگشت نیست.`,
      confirmLabel: "حذف",
      variant: "destructive",
    });
    if (!confirmed) return;

    setBusyId(template._id);
    try {
      const result = await remove({ _id: template._id });
      if (result.success) {
        toast.success("قالب حذف شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در حذف قالب");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-fog/60">
          قالب‌ها متن و متغیرهای آماده برای ایجاد مکاتبه فراهم می‌کنند.
        </p>
        <Button type="button" onClick={openCreate} className="gap-2">
          <Plus className="size-4" aria-hidden="true" />
          قالب جدید
        </Button>
      </div>

      {templates.length === 0 ? (
        <Card variant="glass">
          <CardContent className="py-10 text-center text-body-sm text-fog/60">
            هنوز قالبی ثبت نشده است.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {templates.map((template) => (
            <Card key={template._id} variant="glass">
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold text-moonlight">
                      {template.name || "قالب بدون نام"}
                    </p>
                    <p className="mt-0.5 text-caption text-fog/55">
                      {template.organization?.name || "سازمان نامشخص"}
                      {template.category?.name ? ` · ${template.category.name}` : ""}
                      {template.version ? ` · نسخه ${template.version.toLocaleString("fa-IR")}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px]",
                      template.isActive
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-steel-border/40 bg-white/5 text-fog/60",
                    )}
                  >
                    {template.isActive ? "فعال" : "غیرفعال"}
                  </Badge>
                </div>

                {template.description && (
                  <p className="line-clamp-2 text-body-sm text-fog/70">{template.description}</p>
                )}

                <div className="flex flex-wrap gap-1.5 text-caption text-fog/55">
                  <span>{template.direction ? DIRECTION_LABELS[template.direction as keyof typeof DIRECTION_LABELS] : "—"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{template.type ? TYPE_LABELS[template.type as keyof typeof TYPE_LABELS] : "—"}</span>
                  <span aria-hidden="true">·</span>
                  <span>{(template.variables ?? []).length.toLocaleString("fa-IR")} متغیر</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-steel-border/20 pt-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => openEdit(template)} className="gap-1.5">
                    <Pencil className="size-4" aria-hidden="true" />
                    ویرایش
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void duplicateTemplate(template)}
                    disabled={busyId === template._id}
                    className="gap-1.5"
                  >
                    <Copy className="size-4" aria-hidden="true" />
                    تکثیر
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggleActive(template)}
                    disabled={busyId === template._id}
                    className="gap-1.5"
                  >
                    {busyId === template._id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Power className="size-4" aria-hidden="true" />
                    )}
                    {template.isActive ? "غیرفعال" : "فعال"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void deleteTemplate(template)}
                    disabled={busyId === template._id}
                    className="gap-1.5 text-rose-300"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    حذف
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="text-moonlight">
              {editing ? "ویرایش قالب مکاتبه" : "قالب مکاتبه جدید"}
            </DialogTitle>
            <DialogDescription>
              متن قالب را با متغیرهایی مانند <span dir="ltr">{"{{name}}"}</span> بنویسید.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  control={form.control}
                  name="organizationId"
                  label="سازمان"
                  placeholder="انتخاب سازمان"
                  options={(organizations.length ? organizations : []).map((organization) => ({
                    value: organization._id,
                    label: organization.name || "سازمان بدون نام",
                  }))}
                />
                <FormInput control={form.control} name="name" label="نام قالب" required />
                <FormInput control={form.control} name="enName" label="نام انگلیسی" dir="ltr" />
                <FormSelect
                  control={form.control}
                  name="categoryId"
                  label="دسته‌بندی"
                  placeholder="بدون دسته"
                  options={[
                    { value: "none", label: "بدون دسته" },
                    ...filteredCategories.map((category) => ({
                      value: category._id,
                      label: category.name || "بدون نام",
                    })),
                  ]}
                />
                <FormSelect
                  control={form.control}
                  name="direction"
                  label="جهت"
                  options={DIRECTION.map((value) => ({ value, label: DIRECTION_LABELS[value] }))}
                />
                <FormSelect
                  control={form.control}
                  name="type"
                  label="نوع"
                  options={TYPE.map((value) => ({ value, label: TYPE_LABELS[value] }))}
                />
                <FormSelect
                  control={form.control}
                  name="defaultPriority"
                  label="اولویت پیش‌فرض"
                  options={PRIORITY.map((value) => ({ value, label: PRIORITY_LABELS[value] }))}
                />
                <FormSelect
                  control={form.control}
                  name="defaultConfidentiality"
                  label="محرمانگی پیش‌فرض"
                  options={CONFIDENTIALITY.map((value) => ({
                    value,
                    label: CONFIDENTIALITY_LABELS[value],
                  }))}
                />
              </div>

              <FormTextarea control={form.control} name="description" label="توضیح" rows={2} />
              <FormTextarea control={form.control} name="subjectTemplate" label="قالب موضوع" rows={2} required />
              <FormTextarea control={form.control} name="bodyTemplate" label="قالب متن" rows={6} required />

              <div className="space-y-2 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium text-moonlight">پیش‌نمایش زنده</p>
                  <div className="flex items-center gap-2">
                    {editing && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => void runServerPreview()}
                        disabled={previewLoading}
                      >
                        {previewLoading ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <FileText className="size-4" aria-hidden="true" />
                        )}
                        پیش‌نمایش سرور
                      </Button>
                    )}
                    <FileText className="size-4 text-fog/50" aria-hidden="true" />
                  </div>
                </div>
                <p className="text-body-sm font-semibold text-glacier">
                  {serverPreview?.subject || renderLocal(subjectTemplate || "", variables || []) || "بدون موضوع"}
                </p>
                {serverPreview?.body ? (
                  <div
                    className="text-body-sm leading-7 text-fog/75 [&_a]:text-glacier [&_a]:underline [&_blockquote]:border-s-2 [&_blockquote]:border-steel-border/40 [&_blockquote]:ps-3 [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(serverPreview.body) }}
                  />
                ) : (
                  <p className="whitespace-pre-wrap text-body-sm leading-7 text-fog/75">
                    {renderLocal(bodyTemplate || "", variables || []) || "متن قالب خالی است."}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium text-moonlight">متغیرها</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() =>
                      append({
                        key: "",
                        label: "",
                        type: "text",
                        required: false,
                        defaultValue: "",
                        source: "",
                      })
                    }
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    متغیر
                  </Button>
                </div>

                {fields.map((field, index) => (
                  <div key={field.id} className="grid gap-3 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3 sm:grid-cols-2 lg:grid-cols-6">
                    <FormInput control={form.control} name={`variables.${index}.key`} label="کلید" placeholder="name" dir="ltr" />
                    <FormInput control={form.control} name={`variables.${index}.label`} label="برچسب" />
                    <FormSelect
                      control={form.control}
                      name={`variables.${index}.type`}
                      label="نوع"
                      options={TEMPLATE_VARIABLE_TYPE.map((value) => ({
                        value,
                        label: TEMPLATE_VARIABLE_TYPE_LABELS[value],
                      }))}
                    />
                    <FormInput control={form.control} name={`variables.${index}.defaultValue`} label="مقدار پیش‌فرض" />
                    <div className="flex items-end gap-2">
                      <FormField
                        control={form.control}
                        name={`variables.${index}.required`}
                        render={({ field: requiredField }) => (
                          <FormItem className="flex flex-row items-center gap-2 space-y-0 pb-2">
                            <FormControl>
                              <Switch
                                checked={requiredField.value}
                                onCheckedChange={requiredField.onChange}
                              />
                            </FormControl>
                            <FormLabel className="text-caption">الزامی</FormLabel>
                          </FormItem>
                        )}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="حذف متغیر"
                        className="text-fog/60 hover:text-destructive"
                        onClick={() => removeVariable(index)}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <DialogFooter>
                <Button type="submit" disabled={saving} className="gap-2">
                  {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {editing ? "ذخیره تغییرات" : "ایجاد قالب"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
                  انصراف
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
