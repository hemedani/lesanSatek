import { AlertTriangle, Clock, FileText, Hourglass, MailWarning } from "lucide-react";
import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { HelpLauncher } from "@/components/help/help-launcher";
import { AccessDenied } from "@/components/auth/access-denied";
import { FeatureGuard } from "@/components/feature-guard";
import { StatCard } from "@/components/dashboard/stat-card";
import {
  CorrespondenceStatsCharts,
  type CorrespondenceStatsData,
} from "@/components/correspondence/reports/correspondence-stats-charts";
import { CorrespondenceReportFilters } from "@/components/correspondence/reports/correspondence-report-filters";
import { CorrespondenceAutomation } from "@/components/correspondence/reports/correspondence-automation";
import { getStats } from "@/app/actions/correspondence/getStats";
import { count as countNotifications } from "@/app/actions/correspondenceNotification/count";
import { gets as getOrganizations } from "@/app/actions/organization/gets";
import { getMe } from "@/app/actions/user/getMe";
import { getActiveRoleId } from "@/lib/auth";
import { resolveOrganizationId } from "@/lib/correspondence-org";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { readCount } from "@/lib/correspondence-url";

interface MeResponse {
  _id?: string;
  roles?: { roleId?: string; name?: string; scopeType?: string; scopeId?: string }[];
  units?: { _id: string; organization?: { _id?: string } }[];
  organizations?: { _id: string }[];
}

interface CorrespondenceReportsPageProps {
  basePath: string;
  searchParams: { from?: string; to?: string; org?: string };
}

/**
 * Roles that are not tied to a single organization. The system administrator
 * belongs to none, so without an explicit choice there is nothing to chart —
 * hence the organization picker below.
 */
const SUPER_ROLES = ["Manager", "Admin"];

function parseDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export async function CorrespondenceReportsPage({ basePath, searchParams }: CorrespondenceReportsPageProps) {
  const activeRoleId = await getActiveRoleId();
  const meResult = await getMe({
    _id: 1,
    roles: 1,
    units: { _id: 1, organization: { _id: 1 } },
    organizations: { _id: 1 },
  });
  const me = meResult.success ? (meResult.body as MeResponse | null) : null;
  const canChooseOrganization = (me?.roles ?? []).some(
    (role) => role.name && SUPER_ROLES.includes(role.name),
  );
  const ownOrganizationId = resolveOrganizationId(me, activeRoleId);
  // Only a bypass role may override the scope; for everyone else the resolved
  // organization wins, so `?org=` cannot be used to peek at another tenant.
  const chosenOrganizationId = canChooseOrganization ? searchParams.org : undefined;
  const organizationId = chosenOrganizationId ?? ownOrganizationId;

  const from = parseDate(searchParams.from);
  const to = parseDate(searchParams.to);

  const [statsResult, unreadResult] = organizationId
    ? await Promise.all([
        getStats({
          organizationId,
          ...(from ? { fromDate: from } : {}),
          ...(to ? { toDate: to } : {}),
        }),
        countNotifications({ unread: true }),
      ])
    : [null, null];

  const stats = statsResult?.success ? ((statsResult.body ?? {}) as CorrespondenceStatsData) : null;
  const total = stats?.total ?? 0;
  const overdue = stats?.overdue ?? 0;
  const averageHours = stats?.averageResolutionHours ?? 0;
  const completed = stats?.byStatus?.Completed ?? 0;
  const drafts = (stats?.byStatus?.Draft ?? 0) + (stats?.byStatus?.Registered ?? 0);
  const unread = unreadResult?.success ? readCount(unreadResult.body) : 0;

  // A bypass role has no single organization; offer the list so the system
  // administrator can reach the dashboard instead of a dead end.
  const needsOrganizationChoice = !organizationId && canChooseOrganization;
  const organizationsResult = needsOrganizationChoice
    ? await getOrganizations({ page: 1, limit: 100 }, { _id: 1, name: 1 })
    : null;
  const organizations = organizationsResult?.success
    ? ((organizationsResult.body ?? []) as { _id: string; name?: string }[])
    : [];

  const rangeQuery = [
    from ? `from=${encodeURIComponent(from.toISOString())}` : "",
    to ? `to=${encodeURIComponent(to.toISOString())}` : "",
  ]
    .filter(Boolean)
    .join("&");

  return (
    <div className="space-y-6">
      <PageHeader
        title="گزارش مکاتبات"
        description="تحلیل حجم، وضعیت و زمان رسیدگی به مکاتبات سازمان"
      >
        <HelpLauncher topicId="correspondence-reports" tooltip="راهنمای گزارش مکاتبات" />
      </PageHeader>

      <FeatureGuard
        feature="canViewCorrespondenceReports"
        fallback={<AccessDenied backHref={basePath} backLabel="بازگشت به مکاتبات" />}
      >
        {!organizationId ? (
          needsOrganizationChoice ? (
            <Card variant="glass">
              <CardContent className="space-y-4 py-6">
                <p className="text-body-sm text-fog">
                  {organizations.length > 0
                    ? "برای مشاهده گزارش، سازمان مورد نظر را انتخاب کنید."
                    : "هنوز سازمانی ثبت نشده است."}
                </p>
                {organizations.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {organizations.map((organization) => (
                      <Link
                        key={organization._id}
                        href={`${basePath}?org=${organization._id}${
                          rangeQuery ? `&${rangeQuery}` : ""
                        }`}
                        className="rounded-sm border border-steel-border/60 px-4 py-2 text-body-sm text-moonlight transition-colors hover:border-frost-link/40 hover:text-frost-link"
                      >
                        {organization.name ?? organization._id}
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card variant="glass">
              <CardContent className="flex items-start gap-3 py-6">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
                <p className="text-body-sm text-fog">سازمانی برای نمایش گزارش یافت نشد.</p>
              </CardContent>
            </Card>
          )
        ) : !stats ? (
          <Card variant="glass">
            <CardContent className="flex items-start gap-3 py-6">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
              <p className="text-body-sm text-fog">
                {mapCorrespondenceError(statsResult?.body?.message)}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {chosenOrganizationId && (
              <Link
                href={basePath}
                className="inline-block text-caption text-frost-link hover:underline"
              >
                تغییر سازمان
              </Link>
            )}
            <CorrespondenceReportFilters
              basePath={basePath}
              from={from?.toISOString()}
              to={to?.toISOString()}
              org={chosenOrganizationId}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="کل مکاتبات" value={total} icon={MailWarning} subtitle="در بازه انتخابی" />
              <StatCard
                label="معوق"
                value={overdue}
                icon={Clock}
                iconColor="text-ember"
                iconBg="bg-ember/10"
                subtitle="فراتر از سررسید"
              />
              <StatCard
                label="میانگین زمان رسیدگی"
                value={`${averageHours.toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ساعت`}
                icon={Hourglass}
                iconColor="text-frost-link"
                iconBg="bg-frost-link/10"
                subtitle="از ثبت تا تکمیل"
              />
              <StatCard
                label="تکمیل‌شده"
                value={completed}
                icon={FileText}
                iconColor="text-emerald-400"
                iconBg="bg-emerald-400/10"
                subtitle={`${drafts.toLocaleString("fa-IR")} در جریان ثبت`}
              />
              <StatCard
                label="اعلان‌های خوانده‌نشده"
                value={unread}
                icon={MailWarning}
                iconColor="text-sky-400"
                iconBg="bg-sky-400/10"
                subtitle="در صندوق اعلان‌ها"
              />
            </div>

            <CorrespondenceStatsCharts stats={stats} />

            <FeatureGuard
              feature="canManageCorrespondenceRules"
              fallback={null}
            >
              <CorrespondenceAutomation organizationId={organizationId} />
            </FeatureGuard>
          </div>
        )}
      </FeatureGuard>
    </div>
  );
}
