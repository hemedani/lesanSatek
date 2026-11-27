"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { FlaskConical, Loader2, Pencil, Plus, Power, Trash2, X } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { FormInput } from "@/components/form/form-input";
import { FormSelect } from "@/components/form/form-select";
import { FormTextarea } from "@/components/form/form-textarea";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { add } from "@/app/actions/correspondenceRule/add";
import { update } from "@/app/actions/correspondenceRule/update";
import { remove } from "@/app/actions/correspondenceRule/remove";
import { activate } from "@/app/actions/correspondenceRule/activate";
import { test } from "@/app/actions/correspondenceRule/test";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import {
  RULE_ACTION_TYPE,
  RULE_ACTION_TYPE_LABELS,
  RULE_CONDITION_FIELD,
  RULE_CONDITION_FIELD_LABELS,
  RULE_CONDITION_OPERATOR,
  RULE_CONDITION_OPERATOR_LABELS,
  RULE_TRIGGER,
  RULE_TRIGGER_LABELS,
} from "@/lib/correspondence-labels";
import { cn } from "@/lib/utils";

export interface RuleManagerItem {
  _id: string;
  name?: string;
  description?: string;
  isActive?: boolean;
  priority?: number;
  trigger?: string;
  conditions?: { field?: string; operator?: string; value?: string; valueType?: string }[];
  actions?: { type?: string; params?: Record<string, unknown> }[];
  stopOnMatch?: boolean;
  organization?: { _id?: string; name?: string };
  category?: { _id?: string; name?: string };
}

export interface RuleManagerOption {
  _id: string;
  name?: string;
  organizationId?: string;
}

interface RuleManagerProps {
  rules: RuleManagerItem[];
  organizations: RuleManagerOption[];
  categories: RuleManagerOption[];
}

const conditionSchema = z.object({
  field: z.enum(RULE_CONDITION_FIELD),
  operator: z.enum(RULE_CONDITION_OPERATOR),
  value: z.string().min(1, "مقدار شرط الزامی است"),
  valueType: z.string(),
});

const actionSchema = z.object({
  type: z.enum(RULE_ACTION_TYPE),
  params: z.string(),
});

const schema = z.object({
  organizationId: z.string().min(1, "سازمان را انتخاب کنید"),
  name: z.string().min(1, "نام قاعده الزامی است"),
  description: z.string(),
  trigger: z.enum(RULE_TRIGGER),
  priority: z.string(),
  categoryId: z.string(),
  stopOnMatch: z.boolean(),
  isActive: z.boolean(),
  conditions: z.array(conditionSchema),
  actions: z.array(actionSchema),
});

type RuleFormValues = z.infer<typeof schema>;

const EMPTY_VALUES: RuleFormValues = {
  organizationId: "",
  name: "",
  description: "",
  trigger: "on_create",
  priority: "",
  categoryId: "none",
  stopOnMatch: false,
  isActive: true,
  conditions: [],
  actions: [],
};

const ACTION_PARAM_HINTS: Record<string, string> = {
  assign_unit: '{"unitId": "..."}',
  assign_user: '{"userId": "..."}',
  set_priority: '{"priority": "High"}',
  set_category: '{"categoryId": "..."}',
  add_tag: '{"tag": "..."}',
  link_entity: '{"entityType": "user", "entityId": "...", "relation": "related_to"}',
  notify: '{"channel": "in_app", "title": "...", "message": "..."}',
  request_approval: '{"unitId": "..."}',
  request_signature: '{"role": "..."}',
  auto_reply: '{"body": "..."}',
  archive: "{}",
};

export function RuleManager({ rules, organizations, categories }: RuleManagerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RuleManagerItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [testing, setTesting] = useState<RuleManagerItem | null>(null);
  const [testContext, setTestContext] = useState("{}");
  const [testResult, setTestResult] = useState<{ matched: boolean; ruleId?: string } | null>(null);
  const [testLoading, setTestLoading] = useState(false);

  const form = useForm<RuleFormValues>({
    resolver: zodV4Resolver(schema),
    defaultValues: EMPTY_VALUES,
  });

  const conditionsField = useFieldArray({ control: form.control, name: "conditions" });
  const actionsField = useFieldArray({ control: form.control, name: "actions" });

  const organizationId = useWatch({ control: form.control, name: "organizationId" });
  const actionRows = useWatch({ control: form.control, name: "actions" });

  const filteredCategories = categories.filter(
    (category) => !organizationId || category.organizationId === organizationId,
  );

  const openCreate = () => {
    setEditing(null);
    form.reset({ ...EMPTY_VALUES, organizationId: organizations[0]?._id ?? "" });
    setOpen(true);
  };

  const openEdit = (rule: RuleManagerItem) => {
    setEditing(rule);
    form.reset({
      organizationId: rule.organization?._id ?? organizations[0]?._id ?? "",
      name: rule.name ?? "",
      description: rule.description ?? "",
      trigger: (rule.trigger as RuleFormValues["trigger"]) ?? "on_create",
      priority: rule.priority != null ? String(rule.priority) : "",
      categoryId: rule.category?._id ?? "none",
      stopOnMatch: Boolean(rule.stopOnMatch),
      isActive: rule.isActive !== false,
      conditions: (rule.conditions ?? []).map((condition) => ({
        field: (condition.field as RuleFormValues["conditions"][number]["field"]) ?? "subject",
        operator: (condition.operator as RuleFormValues["conditions"][number]["operator"]) ?? "contains",
        value: condition.value ?? "",
        valueType: condition.valueType ?? "",
      })),
      actions: (rule.actions ?? []).map((action) => ({
        type: (action.type as RuleFormValues["actions"][number]["type"]) ?? "notify",
        params: JSON.stringify(action.params ?? {}, null, 2),
      })),
    });
    setOpen(true);
  };

  const submit = form.handleSubmit(async (values) => {
    if (values.conditions.length === 0) {
      toast.error("حداقل یک شرط برای قاعده تعریف کنید.");
      return;
    }
    if (values.actions.length === 0) {
      toast.error("حداقل یک اقدام برای قاعده تعریف کنید.");
      return;
    }

    const parsedActions: { type: RuleFormValues["actions"][number]["type"]; params: Record<string, unknown> }[] = [];
    for (const action of values.actions) {
      try {
        const parsed = action.params.trim() ? JSON.parse(action.params) : {};
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
        parsedActions.push({ type: action.type, params: parsed as Record<string, unknown> });
      } catch {
        toast.error(`پارامترهای اقدام «${RULE_ACTION_TYPE_LABELS[action.type]}» باید یک شیء JSON معتبر باشد.`);
        return;
      }
    }

    setSaving(true);
    try {
      const priority = values.priority.trim() === "" ? undefined : Number(values.priority);
      if (priority !== undefined && (!Number.isFinite(priority) || priority < 0)) {
        toast.error("اولویت باید یک عدد معتبر باشد.");
        return;
      }

      const basePayload = {
        name: values.name.trim(),
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
        trigger: values.trigger,
        ...(priority !== undefined ? { priority } : {}),
        stopOnMatch: values.stopOnMatch,
        conditions: values.conditions.map((condition) => ({
          field: condition.field,
          operator: condition.operator,
          value: condition.value,
          ...(condition.valueType.trim() ? { valueType: condition.valueType.trim() } : {}),
        })),
        actions: parsedActions,
      };

      const result = editing
        ? await update({ _id: editing._id, ...basePayload, isActive: values.isActive })
        : await add({
            ...basePayload,
            organizationId: values.organizationId,
            isActive: values.isActive,
            ...(values.categoryId !== "none" ? { categoryId: values.categoryId } : {}),
          });

      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }

      toast.success(editing ? "قاعده به‌روزرسانی شد." : "قاعده ایجاد شد.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("خطا در ذخیره قاعده خودکارسازی");
    } finally {
      setSaving(false);
    }
  });

  const toggleActive = async (rule: RuleManagerItem) => {
    setBusyId(rule._id);
    try {
      const result = await activate({ _id: rule._id, active: !rule.isActive });
      if (result.success) {
        toast.success(rule.isActive ? "قاعده غیرفعال شد." : "قاعده فعال شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در تغییر وضعیت قاعده");
    } finally {
      setBusyId(null);
    }
  };

  const deleteRule = async (rule: RuleManagerItem) => {
    const confirmed = await confirmDialog({
      title: "حذف قاعده خودکارسازی",
      description: `قاعده «${rule.name || "بدون نام"}» حذف می‌شود. این اقدام قابل بازگشت نیست.`,
      confirmLabel: "حذف",
      variant: "destructive",
    });
    if (!confirmed) return;

    setBusyId(rule._id);
    try {
      const result = await remove({ _id: rule._id });
      if (result.success) {
        toast.success("قاعده حذف شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در حذف قاعده");
    } finally {
      setBusyId(null);
    }
  };

  const openTest = (rule: RuleManagerItem) => {
    setTesting(rule);
    setTestContext("{}");
    setTestResult(null);
  };

  const runTest = async () => {
    if (!testing) return;
    let context: Record<string, unknown> = {};
    if (testContext.trim()) {
      try {
        const parsed = JSON.parse(testContext);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
        context = parsed as Record<string, unknown>;
      } catch {
        toast.error("متن زمینه آزمون باید یک شیء JSON معتبر باشد.");
        return;
      }
    }

    setTestLoading(true);
    try {
      const result = await test({ _id: testing._id, context });
      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }
      setTestResult({
        matched: Boolean(result.body?.matched),
        ruleId: typeof result.body?.ruleId === "string" ? result.body.ruleId : undefined,
      });
    } catch {
      toast.error("خطا در آزمون قاعده");
    } finally {
      setTestLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-fog/60">
          قاعده‌ها بر اساس رویداد و شرط، اقدام‌های خودکار را به ترتیب اجرا می‌کنند.
        </p>
        <Button type="button" onClick={openCreate} className="gap-2">
          <Plus className="size-4" aria-hidden="true" />
          قاعده جدید
        </Button>
      </div>

      {rules.length === 0 ? (
        <Card variant="glass">
          <CardContent className="py-10 text-center text-body-sm text-fog/60">
            هنوز قاعده‌ای ثبت نشده است.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rules.map((rule) => (
            <Card key={rule._id} variant="glass">
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-body font-semibold text-moonlight">
                      {rule.name || "قاعده بدون نام"}
                    </p>
                    <p className="mt-0.5 text-caption text-fog/55">
                      {rule.organization?.name || "سازمان نامشخص"}
                      {rule.category?.name ? ` · ${rule.category.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {rule.priority != null && (
                      <Badge variant="outline" className="text-[10px]">
                        اولویت {rule.priority.toLocaleString("fa-IR")}
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        rule.isActive
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-steel-border/40 bg-white/5 text-fog/60",
                      )}
                    >
                      {rule.isActive ? "فعال" : "غیرفعال"}
                    </Badge>
                  </div>
                </div>

                {rule.description && (
                  <p className="line-clamp-2 text-body-sm text-fog/70">{rule.description}</p>
                )}

                <div className="flex flex-wrap gap-1.5 text-caption text-fog/55">
                  <span>
                    رویداد:{" "}
                    {rule.trigger
                      ? RULE_TRIGGER_LABELS[rule.trigger as keyof typeof RULE_TRIGGER_LABELS]
                      : "—"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{(rule.conditions ?? []).length.toLocaleString("fa-IR")} شرط</span>
                  <span aria-hidden="true">·</span>
                  <span>{(rule.actions ?? []).length.toLocaleString("fa-IR")} اقدام</span>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-steel-border/20 pt-3">
                  <Button type="button" variant="outline" size="sm" onClick={() => openEdit(rule)} className="gap-1.5">
                    <Pencil className="size-4" aria-hidden="true" />
                    ویرایش
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => openTest(rule)} className="gap-1.5">
                    <FlaskConical className="size-4" aria-hidden="true" />
                    آزمون
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggleActive(rule)}
                    disabled={busyId === rule._id}
                    className="gap-1.5"
                  >
                    {busyId === rule._id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Power className="size-4" aria-hidden="true" />
                    )}
                    {rule.isActive ? "غیرفعال" : "فعال"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void deleteRule(rule)}
                    disabled={busyId === rule._id}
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
              {editing ? "ویرایش قاعده خودکارسازی" : "قاعده خودکارسازی جدید"}
            </DialogTitle>
            <DialogDescription>
              شرط‌ها با «و» ترکیب می‌شوند و اقدام‌ها به ترتیب فهرست اجرا می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                {!editing && (
                  <FormSelect
                    control={form.control}
                    name="organizationId"
                    label="سازمان"
                    options={organizations.map((organization) => ({
                      value: organization._id,
                      label: organization.name || "سازمان بدون نام",
                    }))}
                  />
                )}
                <FormInput control={form.control} name="name" label="نام قاعده" required />
                <FormSelect
                  control={form.control}
                  name="trigger"
                  label="رویداد"
                  options={RULE_TRIGGER.map((value) => ({ value, label: RULE_TRIGGER_LABELS[value] }))}
                />
                <FormInput
                  control={form.control}
                  name="priority"
                  label="اولویت اجرا"
                  placeholder="۰"
                  type="number"
                />
                <p className="-mt-2 text-caption text-fog/55 sm:col-span-2">
                  عدد کمتر یعنی ارزیابی زودتر.
                </p>
                {!editing && (
                  <FormSelect
                    control={form.control}
                    name="categoryId"
                    label="دسته‌بندی"
                    options={[
                      { value: "none", label: "بدون دسته" },
                      ...filteredCategories.map((category) => ({
                        value: category._id,
                        label: category.name || "بدون نام",
                      })),
                    ]}
                  />
                )}
              </div>

              <FormTextarea control={form.control} name="description" label="توضیح" rows={2} />

              <div className="flex flex-wrap gap-6">
                <FormField
                  control={form.control}
                  name="stopOnMatch"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox checked={field.value} onCheckedChange={(value) => field.onChange(value === true)} />
                      </FormControl>
                      <FormLabel>توقف پس از اولین تطابق</FormLabel>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                      <FormLabel>قاعده فعال است</FormLabel>
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium text-moonlight">شرط‌ها</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() =>
                      conditionsField.append({ field: "subject", operator: "contains", value: "", valueType: "" })
                    }
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    شرط
                  </Button>
                </div>
                {conditionsField.fields.length === 0 && (
                  <p className="text-caption text-fog/50">بدون شرط؛ قاعده در هر رویداد اجرا می‌شود.</p>
                )}
                {conditionsField.fields.map((field, index) => (
                  <div
                    key={field.id}
                    className="grid gap-3 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3 sm:grid-cols-2 lg:grid-cols-5"
                  >
                    <FormSelect
                      control={form.control}
                      name={`conditions.${index}.field`}
                      label="فیلد"
                      options={RULE_CONDITION_FIELD.map((value) => ({
                        value,
                        label: RULE_CONDITION_FIELD_LABELS[value],
                      }))}
                    />
                    <FormSelect
                      control={form.control}
                      name={`conditions.${index}.operator`}
                      label="عملگر"
                      options={RULE_CONDITION_OPERATOR.map((value) => ({
                        value,
                        label: RULE_CONDITION_OPERATOR_LABELS[value],
                      }))}
                    />
                    <FormInput control={form.control} name={`conditions.${index}.value`} label="مقدار" />
                    <FormInput
                      control={form.control}
                      name={`conditions.${index}.valueType`}
                      label="نوع مقدار"
                      placeholder="string"
                      dir="ltr"
                    />
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-fog/60 hover:text-destructive"
                        onClick={() => conditionsField.remove(index)}
                      >
                        <X className="size-4" aria-hidden="true" />
                        حذف
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium text-moonlight">اقدام‌ها</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => actionsField.append({ type: "notify", params: "{}" })}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    اقدام
                  </Button>
                </div>
                {actionsField.fields.map((field, index) => (
                  <div
                    key={field.id}
                    className="space-y-3 rounded-xl border border-steel-border/25 bg-white/[0.02] p-3"
                  >
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-52 flex-1">
                        <FormSelect
                          control={form.control}
                          name={`actions.${index}.type`}
                          label={`اقدام ${(index + 1).toLocaleString("fa-IR")}`}
                          options={RULE_ACTION_TYPE.map((value) => ({
                            value,
                            label: RULE_ACTION_TYPE_LABELS[value],
                          }))}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-fog/60 hover:text-destructive"
                        onClick={() => actionsField.remove(index)}
                      >
                        <X className="size-4" aria-hidden="true" />
                        حذف
                      </Button>
                    </div>
                    <FormTextarea
                      control={form.control}
                      name={`actions.${index}.params`}
                      label="پارامترها (JSON)"
                      rows={3}
                      placeholder={ACTION_PARAM_HINTS[actionRows?.[index]?.type ?? "notify"]}
                    />
                  </div>
                ))}
              </div>

              <DialogFooter>
                <Button type="submit" disabled={saving} className="gap-2">
                  {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {editing ? "ذخیره تغییرات" : "ایجاد قاعده"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
                  انصراف
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(testing)} onOpenChange={(next) => !next && setTesting(null)}>
        <DialogContent dir="rtl" className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-moonlight">آزمون قاعده</DialogTitle>
            <DialogDescription>
              زمینه آزمون را به صورت JSON وارد کنید. شرط‌ها روی همین زمینه ارزیابی می‌شوند.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <label htmlFor="rule-test-context" className="text-body-sm text-fog/70">
              زمینه آزمون
            </label>
            <textarea
              id="rule-test-context"
              dir="ltr"
              rows={8}
              value={testContext}
              onChange={(event) => setTestContext(event.target.value)}
              className="w-full rounded-xl border border-steel-border/60 bg-white/[0.03] p-3 font-mono text-caption text-moonlight focus:border-ring focus:ring-3 focus:ring-ring/50"
            />
            {testResult !== null && (
              <div
                className={cn(
                  "rounded-xl border p-3 text-body-sm",
                  testResult.matched
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-300",
                )}
              >
                <p>
                  {testResult.matched
                    ? "شرط‌های قاعده با این زمینه تطابق دارند."
                    : "شرط‌های قاعده با این زمینه تطابق ندارند."}
                </p>
                {testResult.ruleId && (
                  <p className="mt-1 text-caption text-fog/60" dir="ltr">
                    ruleId: {testResult.ruleId}
                  </p>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" onClick={() => void runTest()} disabled={testLoading} className="gap-2">
              {testLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              اجرای آزمون
            </Button>
            <Button type="button" variant="ghost" onClick={() => setTesting(null)}>
              بستن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
