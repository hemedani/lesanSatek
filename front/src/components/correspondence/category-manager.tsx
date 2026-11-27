"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { FolderTree, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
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
import { FormInput } from "@/components/form/form-input";
import { FormSelect } from "@/components/form/form-select";
import { FormTextarea } from "@/components/form/form-textarea";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { add } from "@/app/actions/correspondenceCategory/add";
import { update } from "@/app/actions/correspondenceCategory/update";
import { updateRelations } from "@/app/actions/correspondenceCategory/updateRelations";
import { remove } from "@/app/actions/correspondenceCategory/remove";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import {
  CONFIDENTIALITY,
  CONFIDENTIALITY_LABELS,
  PRIORITY,
  PRIORITY_LABELS,
} from "@/lib/correspondence-labels";
import { cn } from "@/lib/utils";

export interface CategoryManagerItem {
  _id: string;
  name?: string;
  enName?: string;
  description?: string;
  keywords?: string[];
  defaultPriority?: string;
  defaultConfidentiality?: string;
  isActive?: boolean;
  organization?: { _id?: string; name?: string };
  parentCategory?: { _id?: string; name?: string };
  defaultAssigneeUnit?: { _id?: string; name?: string };
}

export interface CategoryManagerOption {
  _id: string;
  name?: string;
  organizationId?: string;
}

interface CategoryManagerProps {
  categories: CategoryManagerItem[];
  organizations: CategoryManagerOption[];
  units: CategoryManagerOption[];
}

const schema = z.object({
  organizationId: z.string().min(1, "سازمان را انتخاب کنید"),
  name: z.string().min(1, "نام دسته‌بندی الزامی است"),
  enName: z.string(),
  description: z.string(),
  keywords: z.string(),
  defaultPriority: z.enum(PRIORITY),
  defaultConfidentiality: z.enum(CONFIDENTIALITY),
  parentCategoryId: z.string(),
  defaultAssigneeUnitId: z.string(),
  isActive: z.boolean(),
});

type CategoryFormValues = z.infer<typeof schema>;

const EMPTY_VALUES: CategoryFormValues = {
  organizationId: "",
  name: "",
  enName: "",
  description: "",
  keywords: "",
  defaultPriority: "Normal",
  defaultConfidentiality: "Internal",
  parentCategoryId: "none",
  defaultAssigneeUnitId: "none",
  isActive: true,
};

interface TreeNode {
  category: CategoryManagerItem;
  depth: number;
}

export function CategoryManager({ categories, organizations, units }: CategoryManagerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryManagerItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const form = useForm<CategoryFormValues>({
    resolver: zodV4Resolver(schema),
    defaultValues: EMPTY_VALUES,
  });

  const organizationId = useWatch({ control: form.control, name: "organizationId" });

  const ordered = useMemo<TreeNode[]>(() => {
    const byParent = new Map<string, CategoryManagerItem[]>();
    const ids = new Set(categories.map((category) => category._id));
    for (const category of categories) {
      const parentId = category.parentCategory?._id;
      const key = parentId && ids.has(parentId) ? parentId : "root";
      const bucket = byParent.get(key) ?? [];
      bucket.push(category);
      byParent.set(key, bucket);
    }

    const result: TreeNode[] = [];
    const visited = new Set<string>();
    const walk = (parentId: string, depth: number) => {
      for (const category of byParent.get(parentId) ?? []) {
        if (visited.has(category._id)) continue;
        visited.add(category._id);
        result.push({ category, depth });
        walk(category._id, depth + 1);
      }
    };
    walk("root", 0);
    for (const category of categories) {
      if (!visited.has(category._id)) result.push({ category, depth: 0 });
    }
    return result;
  }, [categories]);

  const childCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const category of categories) {
      const parentId = category.parentCategory?._id;
      if (parentId) counts.set(parentId, (counts.get(parentId) ?? 0) + 1);
    }
    return counts;
  }, [categories]);

  const filteredParents = categories.filter(
    (category) =>
      (!organizationId || category.organization?._id === organizationId) &&
      category._id !== editing?._id,
  );
  const filteredUnits = units.filter(
    (unit) => !organizationId || unit.organizationId === organizationId,
  );

  const openCreate = () => {
    setEditing(null);
    form.reset({
      ...EMPTY_VALUES,
      organizationId: organizations[0]?._id ?? "",
    });
    setOpen(true);
  };

  const openEdit = (category: CategoryManagerItem) => {
    setEditing(category);
    form.reset({
      organizationId: category.organization?._id ?? organizations[0]?._id ?? "",
      name: category.name ?? "",
      enName: category.enName ?? "",
      description: category.description ?? "",
      keywords: (category.keywords ?? []).join("، "),
      defaultPriority: (category.defaultPriority as CategoryFormValues["defaultPriority"]) ?? "Normal",
      defaultConfidentiality:
        (category.defaultConfidentiality as CategoryFormValues["defaultConfidentiality"]) ?? "Internal",
      parentCategoryId: category.parentCategory?._id ?? "none",
      defaultAssigneeUnitId: category.defaultAssigneeUnit?._id ?? "none",
      isActive: category.isActive !== false,
    });
    setOpen(true);
  };

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      const keywords = values.keywords
        .split(/[،,]/)
        .map((keyword) => keyword.trim())
        .filter(Boolean);

      const payload = {
        name: values.name.trim(),
        ...(values.enName.trim() ? { enName: values.enName.trim() } : {}),
        ...(values.description.trim() ? { description: values.description.trim() } : {}),
        ...(keywords.length ? { keywords } : {}),
        defaultPriority: values.defaultPriority,
        defaultConfidentiality: values.defaultConfidentiality,
      };

      const result = editing
        ? await update({
            _id: editing._id,
            ...payload,
            isActive: values.isActive,
          })
        : await add({
            ...payload,
            organizationId: values.organizationId,
            ...(values.parentCategoryId !== "none" ? { parentCategoryId: values.parentCategoryId } : {}),
            ...(values.defaultAssigneeUnitId !== "none"
              ? { defaultAssigneeUnitId: values.defaultAssigneeUnitId }
              : {}),
          });

      if (!result.success) {
        toast.error(mapCorrespondenceError(result.body?.message));
        return;
      }

      if (
        editing &&
        ((editing.parentCategory?._id ?? "none") !== values.parentCategoryId ||
          (editing.defaultAssigneeUnit?._id ?? "none") !== values.defaultAssigneeUnitId)
      ) {
        const relationResult = await updateRelations({
          _id: editing._id,
          parentCategoryId:
            values.parentCategoryId !== "none" ? values.parentCategoryId : (null as unknown as string),
          defaultAssigneeUnitId:
            values.defaultAssigneeUnitId !== "none" ? values.defaultAssigneeUnitId : (null as unknown as string),
        });
        if (!relationResult.success) {
          toast.error(mapCorrespondenceError(relationResult.body?.message));
          return;
        }
      }

      toast.success(editing ? "دسته‌بندی به‌روزرسانی شد." : "دسته‌بندی ایجاد شد.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("خطا در ذخیره دسته‌بندی");
    } finally {
      setSaving(false);
    }
  });

  const deleteCategory = async (category: CategoryManagerItem) => {
    const children = childCount.get(category._id) ?? 0;
    const confirmed = await confirmDialog({
      title: "حذف دسته‌بندی",
      description: children
        ? `دسته «${category.name || "بدون نام"}» دارای ${children.toLocaleString("fa-IR")} زیردسته است. در صورت ادامه، زیردسته‌ها نیز حذف می‌شوند.`
        : `دسته «${category.name || "بدون نام"}» حذف می‌شود. این اقدام قابل بازگشت نیست.`,
      confirmLabel: "حذف",
      variant: "destructive",
    });
    if (!confirmed) return;

    setBusyId(category._id);
    try {
      const result = await remove({ _id: category._id, hardCascade: true } as never);
      if (result.success) {
        toast.success("دسته‌بندی حذف شد.");
        router.refresh();
      } else {
        toast.error(mapCorrespondenceError(result.body?.message));
      }
    } catch {
      toast.error("خطا در حذف دسته‌بندی");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-fog/60">
          دسته‌بندی‌ها مسیر پیش‌فرض ارجاع و اولویت مکاتبات را تعیین می‌کنند.
        </p>
        <Button type="button" onClick={openCreate} className="gap-2">
          <Plus className="size-4" aria-hidden="true" />
          دسته‌بندی جدید
        </Button>
      </div>

      {ordered.length === 0 ? (
        <Card variant="glass">
          <CardContent className="py-10 text-center text-body-sm text-fog/60">
            هنوز دسته‌بندی‌ای ثبت نشده است.
          </CardContent>
        </Card>
      ) : (
        <Card variant="glass">
          <CardContent className="divide-y divide-steel-border/15 p-0">
            {ordered.map(({ category, depth }) => (
              <div
                key={category._id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                style={{ paddingInlineStart: `${16 + depth * 20}px` }}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <FolderTree className="mt-0.5 size-4 shrink-0 text-fog/45" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-body-sm font-semibold text-moonlight">
                        {category.name || "بدون نام"}
                      </p>
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          category.isActive
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-steel-border/40 bg-white/5 text-fog/60",
                        )}
                      >
                        {category.isActive ? "فعال" : "غیرفعال"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-caption text-fog/55">
                      {category.organization?.name || "سازمان نامشخص"}
                      {category.defaultAssigneeUnit?.name
                        ? ` · ارجاع پیش‌فرض: ${category.defaultAssigneeUnit.name}`
                        : ""}
                      {(childCount.get(category._id) ?? 0) > 0
                        ? ` · ${(childCount.get(category._id) ?? 0).toLocaleString("fa-IR")} زیردسته`
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => openEdit(category)} className="gap-1.5">
                    <Pencil className="size-4" aria-hidden="true" />
                    ویرایش
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 text-rose-300"
                    disabled={busyId === category._id}
                    onClick={() => void deleteCategory(category)}
                  >
                    {busyId === category._id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="size-4" aria-hidden="true" />
                    )}
                    حذف
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={(next) => !saving && setOpen(next)}>
        <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-moonlight">
              {editing ? "ویرایش دسته‌بندی" : "دسته‌بندی جدید"}
            </DialogTitle>
            <DialogDescription>
              دسته‌بندی سطح سازمانی است و می‌تواند زیردسته داشته باشد.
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
                  options={organizations.map((organization) => ({
                    value: organization._id,
                    label: organization.name || "سازمان بدون نام",
                  }))}
                />
                <FormInput control={form.control} name="name" label="نام دسته‌بندی" required />
                <FormInput control={form.control} name="enName" label="نام انگلیسی" dir="ltr" />
                <FormSelect
                  control={form.control}
                  name="parentCategoryId"
                  label="دسته والد"
                  options={[
                    { value: "none", label: "بدون والد" },
                    ...filteredParents.map((category) => ({
                      value: category._id,
                      label: category.name || "بدون نام",
                    })),
                  ]}
                />
                <FormSelect
                  control={form.control}
                  name="defaultAssigneeUnitId"
                  label="واحد ارجاع پیش‌فرض"
                  options={[
                    { value: "none", label: "بدون واحد" },
                    ...filteredUnits.map((unit) => ({
                      value: unit._id,
                      label: unit.name || "واحد بدون نام",
                    })),
                  ]}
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
              <FormInput
                control={form.control}
                name="keywords"
                label="کلیدواژه‌ها"
                placeholder="با کاما جدا کنید"
              />

              {editing && (
                <FormField
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox checked={field.value} onCheckedChange={(value) => field.onChange(value === true)} />
                      </FormControl>
                      <FormLabel>دسته‌بندی فعال است</FormLabel>
                    </FormItem>
                  )}
                />
              )}

              <DialogFooter>
                <Button type="submit" disabled={saving} className="gap-2">
                  {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {editing ? "ذخیره تغییرات" : "ایجاد دسته‌بندی"}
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
