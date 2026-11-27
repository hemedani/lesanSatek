import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { HelpLauncher } from "@/components/help/help-launcher";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AccessDenied } from "@/components/auth/access-denied";
import { FeatureGuard } from "@/components/feature-guard";
import {
  TemplateManager,
  type TemplateManagerItem,
  type TemplateManagerOption,
} from "@/components/correspondence/template-manager";
import {
  CategoryManager,
  type CategoryManagerItem,
} from "@/components/correspondence/category-manager";
import { RuleManager, type RuleManagerItem } from "@/components/correspondence/rule-manager";
import { gets as getTemplates } from "@/app/actions/correspondenceTemplate/gets";
import { gets as getCategories } from "@/app/actions/correspondenceCategory/gets";
import { gets as getRules } from "@/app/actions/correspondenceRule/gets";
import { gets as getUnits } from "@/app/actions/unit/gets";
import { getMe } from "@/app/actions/user/getMe";
import { getActiveRoleId } from "@/lib/auth";
import { fetchOrganizationOptions } from "@/lib/correspondence-pickers";
import { resolveOrganizationId } from "@/lib/correspondence-org";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";

interface MeRole {
  roleId?: string;
  name?: string;
  scopeType?: string;
  scopeId?: string;
}

interface MeResponse {
  _id?: string;
  roles?: MeRole[];
  units?: { _id: string; organization?: { _id?: string } }[];
  organizations?: { _id: string }[];
}

interface OrganizationOption {
  _id: string;
  name?: string;
}

function refId(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && "_id" in value) {
    return String((value as { _id?: unknown })._id ?? "");
  }
  return "";
}

export async function CorrespondenceSettingsPage({
  basePath,
  defaultTab = "templates",
}: {
  basePath: string;
  defaultTab?: "templates" | "categories" | "rules";
}) {
  const activeRoleId = await getActiveRoleId();
  const [meResult, templatesResult, categoriesResult, rulesResult, organizationOptions, unitsResult] =
    await Promise.all([
      getMe({ _id: 1, roles: 1, units: { _id: 1, organization: { _id: 1 } }, organizations: { _id: 1 } }),
      getTemplates({ page: 1, limit: 200 }, {
        _id: 1,
        name: 1,
        enName: 1,
        description: 1,
        subjectTemplate: 1,
        bodyTemplate: 1,
        direction: 1,
        type: 1,
        defaultPriority: 1,
        defaultConfidentiality: 1,
        variables: 1,
        isActive: 1,
        version: 1,
        organization: { _id: 1, name: 1 },
        category: { _id: 1, name: 1 },
      }),
      getCategories({ page: 1, limit: 200 }, {
        _id: 1,
        name: 1,
        enName: 1,
        description: 1,
        keywords: 1,
        defaultPriority: 1,
        defaultConfidentiality: 1,
        isActive: 1,
        organization: { _id: 1, name: 1 },
        parentCategory: { _id: 1, name: 1 },
        defaultAssigneeUnit: { _id: 1, name: 1 },
      }),
      getRules({ page: 1, limit: 200 }, {
        _id: 1,
        name: 1,
        description: 1,
        isActive: 1,
        priority: 1,
        trigger: 1,
        conditions: 1,
        actions: 1,
        stopOnMatch: 1,
        organization: { _id: 1, name: 1 },
        category: { _id: 1, name: 1 },
      }),
      fetchOrganizationOptions("", 200),
      getUnits({ page: 1, limit: 500 }, { _id: 1, name: 1, organization: { _id: 1 } }),
    ]);

  const me = meResult.success ? (meResult.body as MeResponse | null) : null;
  const roleNames = (me?.roles ?? []).map((role) => role.name ?? "");
  const isGlobalManager = roleNames.some((name) => name === "Manager" || name === "Admin");
  const resolvedOrganizationId = resolveOrganizationId(me, activeRoleId);

  let organizations: OrganizationOption[] = organizationOptions.map((organization) => ({
    _id: organization._id,
    name: organization.name,
  }));

  if (!isGlobalManager) {
    if (resolvedOrganizationId) {
      organizations = organizations.filter((organization) => organization._id === resolvedOrganizationId);
    }
    if (organizations.length === 0 && resolvedOrganizationId) {
      organizations = [{ _id: resolvedOrganizationId, name: undefined }];
    }
  }

  const units = Array.isArray(unitsResult.body)
    ? (unitsResult.body as { _id?: string; name?: string; organization?: { _id?: string } }[]).map(
        (unit) => ({
          _id: unit._id ?? "",
          name: unit.name,
          organizationId: unit.organization?._id,
        }),
      )
    : [];

  const templates: TemplateManagerItem[] = Array.isArray(templatesResult.body)
    ? (templatesResult.body as TemplateManagerItem[]).filter((template) => Boolean(template._id))
    : [];

  const categories: CategoryManagerItem[] = Array.isArray(categoriesResult.body)
    ? (categoriesResult.body as CategoryManagerItem[]).filter((category) => Boolean(category._id))
    : [];

  const rules: RuleManagerItem[] = Array.isArray(rulesResult.body)
    ? (rulesResult.body as RuleManagerItem[])
        .filter((rule) => Boolean(rule._id))
        .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100))
    : [];

  const categoriesForTemplates: TemplateManagerOption[] = categories.map((category) => ({
    _id: category._id,
    name: category.name,
    organizationId: category.organization?._id ?? refId(category.organization),
  }));

  const categoriesForRules: TemplateManagerOption[] = categories.map((category) => ({
    _id: category._id,
    name: category.name,
    organizationId: category.organization?._id ?? refId(category.organization),
  }));

  const firstError = [templatesResult, categoriesResult, rulesResult].find((result) => !result.success);

  return (
    <div className="space-y-6">
      <PageHeader
        title="قالب‌ها، دسته‌بندی‌ها و قواعد"
        description="پیکربندی خودکارسازی و متن‌های آماده مکاتبات سازمان"
      >
        <HelpLauncher topicId="correspondence-settings" tooltip="راهنمای تنظیمات مکاتبات" />
      </PageHeader>

      {firstError && (
        <Card variant="glass">
          <CardContent className="flex items-start gap-3 py-5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
            <p className="text-body-sm text-fog">{mapCorrespondenceError(firstError.body?.message)}</p>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue={defaultTab} className="w-full" dir="rtl">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="templates">قالب‌ها</TabsTrigger>
          <TabsTrigger value="categories">دسته‌بندی‌ها</TabsTrigger>
          <TabsTrigger value="rules">قواعد خودکارسازی</TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="mt-4">
          <FeatureGuard
            feature="canManageCorrespondenceTemplates"
            fallback={
              <AccessDenied
                backHref={basePath}
                backLabel="بازگشت به مکاتبات"
              />
            }
          >
            <TemplateManager
              templates={templates}
              organizations={organizations}
              categories={categoriesForTemplates}
            />
          </FeatureGuard>
        </TabsContent>

        <TabsContent value="categories" className="mt-4">
          <FeatureGuard
            feature="canManageCorrespondenceTemplates"
            fallback={
              <AccessDenied
                backHref={basePath}
                backLabel="بازگشت به مکاتبات"
              />
            }
          >
            <CategoryManager
              categories={categories}
              organizations={organizations}
              units={units}
            />
          </FeatureGuard>
        </TabsContent>

        <TabsContent value="rules" className="mt-4">
          <FeatureGuard
            feature="canManageCorrespondenceRules"
            fallback={
              <AccessDenied
                backHref={basePath}
                backLabel="بازگشت به مکاتبات"
              />
            }
          >
            <RuleManager rules={rules} organizations={organizations} categories={categoriesForRules} />
          </FeatureGuard>
        </TabsContent>
      </Tabs>
    </div>
  );
}
