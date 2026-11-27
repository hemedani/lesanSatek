"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch, type Control, type FieldPath } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { ArrowRight, Building2, FileText, Loader2, Plus, Send, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { HelpLauncher } from "@/components/help/help-launcher";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FormInput } from "@/components/form/form-input";
import { FormSelect } from "@/components/form/form-select";
import { FormTextarea } from "@/components/form/form-textarea";
import { DocumentEditor } from "@/components/correspondence/document-editor";
import { AttachmentPicker } from "@/components/correspondence/attachment-picker";
import { TemplatePicker, type TemplateApplyPayload } from "@/components/correspondence/template-picker";
import { FormJalaliDatePicker } from "@/components/form/form-jalali-date-picker";
import { FormSearchSelect } from "@/components/form/form-search-select";
import { FormSearchMultiSelect } from "@/components/form/form-search-multi-select";
import { useAuthStore } from "@/stores/authStore";
import {
  fetchCorrespondenceCategoryOptions,
  fetchTagOptions,
  fetchUnitOptions,
  fetchUserOptions,
} from "@/lib/correspondence-pickers";
import { add } from "@/app/actions/correspondence/add";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import {
  CONFIDENTIALITY,
  CONFIDENTIALITY_LABELS,
  DIRECTION,
  DIRECTION_LABELS,
  PRIORITY,
  PRIORITY_LABELS,
  RECIPIENT_KIND,
  RECIPIENT_KIND_LABELS,
  TYPE,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";
import { resolveActiveUnitId, resolveOrganizationId } from "@/lib/correspondence-org";
import { sanitizeHtml, sanitizedText } from "@/lib/sanitize-html";

const recipientSchema = z.object({
  kind: z.enum(["to", "cc", "bcc"]),
  partyKind: z.enum(["internal", "external"]),
  unitId: z.string().optional(),
  userId: z.string().optional(),
  name: z.string().optional(),
  organizationName: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
});

const composeSchema = z
  .object({
    direction: z.enum(["incoming", "outgoing", "internal"]),
    type: z.enum([
      "letter",
      "memorandum",
      "directive",
      "circular",
      "report",
      "request",
      "complaint",
      "notification",
      "other",
    ]),
    priority: z.enum(["Low", "Normal", "High", "Urgent"]),
    confidentiality: z.enum(["Public", "Internal", "Confidential", "Secret"]),
    subject: z.string().min(1, "موضوع مکاتبه الزامی است"),
    summary: z.string().optional(),
    content: z.string().optional(),
    attachmentIds: z.array(z.string()),
    templateId: z.string().optional(),
    senderKind: z.enum(["internal", "external"]),
    senderUnitId: z.string().optional(),
    senderUserId: z.string().optional(),
    senderName: z.string().optional(),
    senderOrganizationName: z.string().optional(),
    senderAddress: z.string().optional(),
    senderPhone: z.string().optional(),
    senderEmail: z.string().optional(),
    senderReferenceNumber: z.string().optional(),
    ownerUnitId: z.string().optional(),
    assignedToId: z.string().optional(),
    dueDate: z.string().optional(),
    keywords: z.string().optional(),
    categoryId: z.string().optional(),
    tagIds: z.array(z.string()),
    recipients: z.array(recipientSchema),
    registerNow: z.boolean(),
    number: z.string().optional(),
    registeredAt: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.senderKind === "internal" && !data.senderUnitId && !data.senderUserId) {
      ctx.addIssue({
        code: "custom",
        path: ["senderUnitId"],
        message: "واحد یا کاربر فرستنده را انتخاب کنید",
      });
    }
    if (
      data.senderKind === "external" &&
      !data.senderName?.trim() &&
      !data.senderOrganizationName?.trim()
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["senderName"],
        message: "نام یا سازمان فرستنده خارجی را وارد کنید",
      });
    }
  });

type ComposeValues = z.infer<typeof composeSchema>;

interface ComposeProps {
  basePath: string;
  panelTitle: string;
}

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: React.ElementType;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card variant="glass" className="[--card-spacing:--spacing(5)]">
      <CardHeader className="border-b border-steel-border/15">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-electric-iris/10 text-frost-link ring-1 ring-inset ring-electric-iris/20">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-body-sm font-medium text-moonlight">{title}</CardTitle>
            {description && <p className="mt-1 text-caption leading-6 text-fog/60">{description}</p>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-1">{children}</CardContent>
    </Card>
  );
}

function RequiredMark() {
  return <span className="text-ember">*</span>;
}

function RecipientRow({
  index,
  control,
  onRemove,
  canRemove,
}: {
  index: number;
  control: Control<ComposeValues>;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const partyKind = useWatch({
    control,
    name: `recipients.${index}.partyKind` as FieldPath<ComposeValues>,
  });

  return (
    <div className="rounded-xl border border-steel-border/25 bg-white/[0.02] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-caption text-fog/60">گیرنده {(index + 1).toLocaleString("fa-IR")}</span>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label="حذف گیرنده"
            className="text-fog/60 hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormSelect
          control={control}
          name={`recipients.${index}.kind` as FieldPath<ComposeValues>}
          label="نوع گیرنده"
          options={RECIPIENT_KIND.map((value) => ({
            value,
            label: RECIPIENT_KIND_LABELS[value],
          }))}
        />
        <FormSelect
          control={control}
          name={`recipients.${index}.partyKind` as FieldPath<ComposeValues>}
          label="داخلی یا خارجی"
          options={[
            { value: "internal", label: "داخلی" },
            { value: "external", label: "خارجی" },
          ]}
        />
      </div>

      {partyKind === "external" ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormInput
            control={control}
            name={`recipients.${index}.name` as FieldPath<ComposeValues>}
            label="نام گیرنده"
            placeholder="نام و نام خانوادگی"
          />
          <FormInput
            control={control}
            name={`recipients.${index}.organizationName` as FieldPath<ComposeValues>}
            label="نام سازمان"
            placeholder="نام سازمان یا شرکت"
          />
          <FormInput
            control={control}
            name={`recipients.${index}.phone` as FieldPath<ComposeValues>}
            label="تلفن"
            placeholder="۰۲۱..."
          />
          <FormInput
            control={control}
            name={`recipients.${index}.email` as FieldPath<ComposeValues>}
            label="ایمیل"
            type="email"
            placeholder="name@example.com"
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <FormSearchSelect
            control={control}
            name={`recipients.${index}.unitId` as FieldPath<ComposeValues>}
            label="واحد داخلی"
            placeholder="انتخاب واحد"
            fetcher={fetchUnitOptions}
          />
          <FormSearchSelect
            control={control}
            name={`recipients.${index}.userId` as FieldPath<ComposeValues>}
            label="کاربر داخلی"
            placeholder="انتخاب کاربر"
            fetcher={fetchUserOptions}
          />
        </div>
      )}
    </div>
  );
}

export function CorrespondenceCompose({ basePath, panelTitle }: ComposeProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const activeRoleId = useAuthStore((state) => state.activeRoleId);
  const organizationId = resolveOrganizationId(user, activeRoleId);
  const activeUnitId = resolveActiveUnitId(user, activeRoleId);

  const [saving, setSaving] = useState(false);
  const [recipientError, setRecipientError] = useState("");
  const allowLeaveRef = useRef(false);

  const form = useForm<ComposeValues>({
    resolver: zodV4Resolver(composeSchema),
    defaultValues: {
      direction: "outgoing",
      type: "letter",
      priority: "Normal",
      confidentiality: "Internal",
      subject: "",
      summary: "",
      content: "",
      attachmentIds: [],
      templateId: "",
      senderKind: "internal",
      senderUnitId: "",
      senderUserId: "",
      senderName: "",
      senderOrganizationName: "",
      senderAddress: "",
      senderPhone: "",
      senderEmail: "",
      senderReferenceNumber: "",
      ownerUnitId: "",
      assignedToId: "",
      dueDate: "",
      keywords: "",
      categoryId: "",
      tagIds: [],
      recipients: [
        {
          kind: "to",
          partyKind: "internal",
          unitId: "",
          userId: "",
          name: "",
          organizationName: "",
          phone: "",
          email: "",
        },
      ],
      registerNow: false,
      number: "",
      registeredAt: "",
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: "recipients" });
  const senderKind = useWatch({ control: form.control, name: "senderKind" });
  const registerNow = useWatch({ control: form.control, name: "registerNow" });
  const direction = useWatch({ control: form.control, name: "direction" });
  const isDirty = form.formState.isDirty;

  useEffect(() => {
    if (!activeUnitId) return;
    if (!form.getValues("senderUnitId")) {
      form.setValue("senderUnitId", activeUnitId, { shouldDirty: false });
    }
    if (!form.getValues("ownerUnitId")) {
      form.setValue("ownerUnitId", activeUnitId, { shouldDirty: false });
    }
  }, [activeUnitId, form]);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isDirty || allowLeaveRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleBack = () => {
    if (isDirty && !allowLeaveRef.current) {
      const confirmed = window.confirm("تغییرات ذخیره‌نشده از بین می‌رود. ادامه می‌دهید؟");
      if (!confirmed) return;
    }
    allowLeaveRef.current = true;
    router.push(basePath);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    void form.handleSubmit(submit)(event);
  };

  const applyTemplate = (payload: TemplateApplyPayload) => {
    form.setValue("subject", payload.subject, { shouldDirty: true, shouldValidate: true });
    form.setValue("content", payload.content, { shouldDirty: true, shouldValidate: true });
    form.setValue("templateId", payload.templateId, { shouldDirty: true });
    if (payload.direction) {
      form.setValue("direction", payload.direction as ComposeValues["direction"], {
        shouldDirty: true,
      });
    }
    if (payload.type) {
      form.setValue("type", payload.type as ComposeValues["type"], { shouldDirty: true });
    }
    if (payload.priority) {
      form.setValue("priority", payload.priority as ComposeValues["priority"], {
        shouldDirty: true,
      });
    }
    if (payload.confidentiality) {
      form.setValue(
        "confidentiality",
        payload.confidentiality as ComposeValues["confidentiality"],
        { shouldDirty: true },
      );
    }
  };

  const submit = async (data: ComposeValues) => {
    setRecipientError("");

    for (let index = 0; index < data.recipients.length; index += 1) {
      const recipient = data.recipients[index];
      if (recipient.partyKind === "internal" && !recipient.unitId && !recipient.userId) {
        setRecipientError(`گیرنده ${index + 1}: واحد یا کاربر داخلی را انتخاب کنید.`);
        return;
      }
      if (
        recipient.partyKind === "external" &&
        !recipient.name?.trim() &&
        !recipient.organizationName?.trim()
      ) {
        setRecipientError(`گیرنده ${index + 1}: نام یا سازمان خارجی را وارد کنید.`);
        return;
      }
    }

    if (!organizationId) {
      toast.error("سازمان محل فعالیت شما مشخص نیست. نقش فعال خود را بررسی کنید.");
      return;
    }

    const contentHtml = sanitizeHtml(data.content);

    setSaving(true);
    try {
      const result = await add({
        organizationId,
        direction: data.direction,
        type: data.type,
        priority: data.priority,
        confidentiality: data.confidentiality,
        subject: data.subject.trim(),
        summary: data.summary?.trim() || undefined,
        content: sanitizedText(contentHtml) ? contentHtml : undefined,
        attachmentIds: data.attachmentIds,
        ...(data.templateId ? { templateId: data.templateId } : {}),
        language: "fa",
        ...(data.categoryId ? { categoryId: data.categoryId } : {}),
        ...(data.tagIds.length ? { tagIds: data.tagIds } : {}),
        sender:
          data.senderKind === "internal"
            ? {
                kind: "internal",
                ...(data.senderUnitId ? { unitId: data.senderUnitId } : {}),
                ...(data.senderUserId ? { userId: data.senderUserId } : {}),
              }
            : {
                kind: "external",
                external: {
                  ...(data.senderName?.trim() ? { name: data.senderName.trim() } : {}),
                  ...(data.senderOrganizationName?.trim()
                    ? { organizationName: data.senderOrganizationName.trim() }
                    : {}),
                  ...(data.senderAddress?.trim() ? { address: data.senderAddress.trim() } : {}),
                  ...(data.senderPhone?.trim() ? { phone: data.senderPhone.trim() } : {}),
                  ...(data.senderEmail?.trim() ? { email: data.senderEmail.trim() } : {}),
                  ...(data.senderReferenceNumber?.trim()
                    ? { referenceNumber: data.senderReferenceNumber.trim() }
                    : {}),
                },
              },
        recipients: data.recipients.map((recipient) =>
          recipient.partyKind === "internal"
            ? {
                kind: recipient.kind,
                ...(recipient.unitId ? { unitId: recipient.unitId } : {}),
                ...(recipient.userId ? { userId: recipient.userId } : {}),
              }
            : {
                kind: recipient.kind,
                external: {
                  ...(recipient.name?.trim() ? { name: recipient.name.trim() } : {}),
                  ...(recipient.organizationName?.trim()
                    ? { organizationName: recipient.organizationName.trim() }
                    : {}),
                  ...(recipient.phone?.trim() ? { phone: recipient.phone.trim() } : {}),
                  ...(recipient.email?.trim() ? { email: recipient.email.trim() } : {}),
                },
              },
        ),
        ...(data.ownerUnitId ? { ownerUnitId: data.ownerUnitId } : {}),
        ...(data.assignedToId ? { assignedToId: data.assignedToId } : {}),
        ...(data.dueDate ? { dueDate: new Date(data.dueDate) } : {}),
        keywords: (data.keywords || "")
          .split(/[،,]/)
          .map((keyword) => keyword.trim())
          .filter(Boolean),
        registerNow: data.registerNow,
        ...(data.registerNow && data.number?.trim() ? { number: data.number.trim() } : {}),
        ...(data.registerNow && data.registeredAt
          ? { registeredAt: new Date(data.registeredAt) }
          : {}),
      });

      if (result.success && result.body?._id) {
        allowLeaveRef.current = true;
        toast.success(data.registerNow ? "مکاتبه ثبت و شماره‌گذاری شد" : "پیش‌نویس مکاتبه ایجاد شد");
        router.push(`${basePath}/${result.body._id}`);
        return;
      }

      const message = mapCorrespondenceError(result.body?.message);
      if (message.includes("تکراری")) {
        form.setError("number", { type: "server", message });
        toast.error(message);
      } else {
        toast.error(message);
      }
    } catch {
      toast.error("خطا در ایجاد مکاتبه");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <PageHeader
        title="مکاتبه جدید"
        description="مکاتبه را به‌صورت پیش‌نویس ذخیره کنید یا با شماره‌گذاری ثبت کنید."
      >
        <Button type="button" variant="ghost" onClick={handleBack} className="gap-2">
          <ArrowRight className="size-5" aria-hidden="true" />
          بازگشت به {panelTitle}
        </Button>
        <HelpLauncher topicId="correspondence-compose" tooltip="راهنمای ایجاد مکاتبه" />
      </PageHeader>

      <Form {...form}>
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <SectionCard
            icon={FileText}
            title="مشخصات مکاتبه"
            description="جهت، نوع و متن اصلی مکاتبه را مشخص کنید."
          >
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-body-sm text-fog/60">
                  می‌توانید مشخصات و متن مکاتبه را از یک قالب آماده شروع کنید.
                </p>
                <TemplatePicker
                  organizationId={organizationId}
                  direction={direction}
                  disabled={saving}
                  onApply={applyTemplate}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                  name="priority"
                  label="اولویت"
                  options={PRIORITY.map((value) => ({ value, label: PRIORITY_LABELS[value] }))}
                />
                <FormSelect
                  control={form.control}
                  name="confidentiality"
                  label="محرمانگی"
                  options={CONFIDENTIALITY.map((value) => ({
                    value,
                    label: CONFIDENTIALITY_LABELS[value],
                  }))}
                />
              </div>

              <FormField
                control={form.control}
                name="subject"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      موضوع <RequiredMark />
                    </FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ""} placeholder="موضوع مکاتبه" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormTextarea
                control={form.control}
                name="summary"
                label="خلاصه"
                placeholder="خلاصه کوتاه برای فهرست و جستجو"
                rows={2}
              />

              <FormField
                control={form.control}
                name="content"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>متن مکاتبه</FormLabel>
                    <FormControl>
                      <DocumentEditor
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        placeholder="متن مکاتبه را وارد کنید..."
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="attachmentIds"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>پیوست‌ها</FormLabel>
                    <AttachmentPicker
                      value={field.value ?? []}
                      onChange={field.onChange}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </SectionCard>

          <SectionCard
            icon={Building2}
            title="فرستنده"
            description="فرستنده داخلی را از واحد یا کاربر انتخاب کنید، یا اطلاعات فرستنده خارجی را وارد کنید."
          >
            <div className="space-y-5">
              <FormSelect
                control={form.control}
                name="senderKind"
                label="نوع فرستنده"
                options={[
                  { value: "internal", label: "داخلی" },
                  { value: "external", label: "خارجی" },
                ]}
              />

              {senderKind === "internal" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormSearchSelect
                    control={form.control}
                    name="senderUnitId"
                    label="واحد فرستنده"
                    placeholder="انتخاب واحد"
                    fetcher={fetchUnitOptions}
                  />
                  <FormSearchSelect
                    control={form.control}
                    name="senderUserId"
                    label="کاربر فرستنده"
                    placeholder="انتخاب کاربر"
                    fetcher={fetchUserOptions}
                  />
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormInput
                    control={form.control}
                    name="senderName"
                    label="نام فرستنده"
                    placeholder="نام و نام خانوادگی"
                  />
                  <FormInput
                    control={form.control}
                    name="senderOrganizationName"
                    label="سازمان فرستنده"
                    placeholder="نام سازمان یا شرکت"
                  />
                  <FormInput
                    control={form.control}
                    name="senderAddress"
                    label="نشانی"
                    placeholder="نشانی فرستنده"
                  />
                  <FormInput
                    control={form.control}
                    name="senderPhone"
                    label="تلفن"
                    placeholder="۰۲۱..."
                  />
                  <FormInput
                    control={form.control}
                    name="senderEmail"
                    label="ایمیل"
                    type="email"
                    placeholder="name@example.com"
                  />
                  <FormInput
                    control={form.control}
                    name="senderReferenceNumber"
                    label="شماره نامه فرستنده"
                    placeholder="شماره مرجع"
                  />
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard
            icon={Users}
            title="گیرندگان"
            description="یک یا چند گیرنده اصلی، رونوشت یا رونوشت مخفی اضافه کنید."
          >
            <div className="space-y-4">
              {fields.map((field, index) => (
                <RecipientRow
                  key={field.id}
                  index={index}
                  control={form.control}
                  canRemove={fields.length > 1}
                  onRemove={() => remove(index)}
                />
              ))}

              {recipientError && (
                <p role="alert" className="text-body-sm text-ember">
                  {recipientError}
                </p>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  append({
                    kind: "to",
                    partyKind: "internal",
                    unitId: "",
                    userId: "",
                    name: "",
                    organizationName: "",
                    phone: "",
                    email: "",
                  })
                }
                className="gap-1.5"
              >
                <Plus className="size-4" aria-hidden="true" />
                افزودن گیرنده
              </Button>
            </div>
          </SectionCard>

          <SectionCard
            icon={Send}
            title="سازمان‌دهی و ثبت"
            description="واحد مالک، مسئول اقدام، مهلت و حالت ثبت را مشخص کنید."
          >
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSearchSelect
                  control={form.control}
                  name="ownerUnitId"
                  label="واحد مالک"
                  placeholder="انتخاب واحد"
                  fetcher={fetchUnitOptions}
                />
                <FormSearchSelect
                  control={form.control}
                  name="assignedToId"
                  label="مسئول اقدام"
                  placeholder="انتخاب کاربر"
                  fetcher={fetchUserOptions}
                />
                <FormJalaliDatePicker
                  control={form.control}
                  name="dueDate"
                  label="مهلت اقدام"
                  placeholder="بدون مهلت"
                />
                <FormInput
                  control={form.control}
                  name="keywords"
                  label="کلیدواژه‌ها"
                  placeholder="با ویرگول جدا کنید"
                />
                <FormSearchSelect
                  control={form.control}
                  name="categoryId"
                  label="دسته‌بندی"
                  placeholder="انتخاب دسته‌بندی"
                  fetcher={(search) =>
                    organizationId
                      ? fetchCorrespondenceCategoryOptions(organizationId, search)
                      : Promise.resolve([])
                  }
                />
                <FormSearchMultiSelect
                  control={form.control}
                  name="tagIds"
                  label="برچسب‌ها"
                  placeholder="انتخاب برچسب"
                  fetcher={fetchTagOptions}
                />
              </div>

              <FormField
                control={form.control}
                name="registerNow"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between gap-4 rounded-xl border border-steel-border/25 bg-white/[0.02] px-4 py-3">
                      <div>
                        <FormLabel className="cursor-pointer">
                          ثبت و شماره‌گذاری فوری
                        </FormLabel>
                        <p className="mt-1 text-caption text-fog/60">
                          در صورت غیرفعال بودن، مکاتبه به‌صورت پیش‌نویس ذخیره می‌شود.
                        </p>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {registerNow && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormInput
                    control={form.control}
                    name="number"
                    label="شماره مکاتبه"
                    placeholder="در صورت خالی بودن، خودکار تولید می‌شود"
                  />
                  <FormJalaliDatePicker
                    control={form.control}
                    name="registeredAt"
                    label="تاریخ ثبت"
                    placeholder="امروز"
                  />
                </div>
              )}
            </div>
          </SectionCard>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-steel-border/20 pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={handleBack}
              disabled={saving}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className={cn("min-w-36 gap-2")}
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              {registerNow ? "ثبت مکاتبه" : "ذخیره پیش‌نویس"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
