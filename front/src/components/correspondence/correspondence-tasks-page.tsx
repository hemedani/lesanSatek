import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { HelpLauncher } from "@/components/help/help-launcher";
import {
  CorrespondenceTasks,
  type CorrespondenceTaskItem,
} from "@/components/correspondence/correspondence-tasks";
import { getMyTasks } from "@/app/actions/correspondenceRouting/getMyTasks";
import { get as getCorrespondence } from "@/app/actions/correspondence/get";
import { fetchUnitOptions, fetchUserOptions } from "@/lib/correspondence-pickers";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";

interface RawTask {
  _id?: string;
  action?: string;
  status?: string;
  instruction?: string;
  dueDate?: string | Date | null;
  readAt?: string | Date | null;
  createdAt?: string | Date | null;
  isUrgent?: boolean;
  isBlocking?: boolean;
  correspondence?: unknown;
  fromUnit?: unknown;
  fromUser?: unknown;
  toUnit?: unknown;
  toUser?: unknown;
}

interface CorrespondenceSummary {
  _id?: string;
  number?: string;
  subject?: string;
  status?: string;
  confidentiality?: string;
}

function refId(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && "_id" in value) {
    return String((value as { _id?: unknown })._id ?? "");
  }
  return "";
}

const NOW_MS = Date.now();

function dateIso(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export async function CorrespondenceTasksPage({ basePath }: { basePath: string }) {
  const result = await getMyTasks({
    status: ["pending", "in_progress", "overdue"],
    page: 1,
    limit: 100,
  });

  const header = (
    <PageHeader
      title="وظایف من"
      description="ارجاع‌ها و امضاهای در انتظار اقدام شما"
    >
      <HelpLauncher topicId="correspondence-tasks" tooltip="راهنمای وظایف مکاتبات" />
    </PageHeader>
  );

  if (!result.success) {
    return (
      <div className="space-y-6">
        {header}
        <Card variant="glass">
          <CardContent className="flex items-start gap-3 py-6">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
            <p className="text-body-sm text-fog">
              {mapCorrespondenceError(result.body?.message)}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const rawTasks = Array.isArray(result.body) ? (result.body as RawTask[]) : [];
  const correspondenceIds = [
    ...new Set(rawTasks.map((task) => refId(task.correspondence)).filter(Boolean)),
  ];

  const [correspondenceResults, unitOptions, userOptions] = await Promise.all([
    Promise.all(
      correspondenceIds.map((id) =>
        getCorrespondence(
          { _id: id },
          {
            _id: 1,
            number: 1,
            subject: 1,
            status: 1,
            confidentiality: 1,
          },
        ),
      ),
    ),
    fetchUnitOptions("", 500),
    fetchUserOptions("", 500),
  ]);

  const correspondenceMap = new Map<string, CorrespondenceSummary>();
  for (const response of correspondenceResults) {
    const doc = Array.isArray(response.body)
      ? (response.body[0] as CorrespondenceSummary | undefined)
      : undefined;
    if (doc?._id) correspondenceMap.set(doc._id, doc);
  }

  const unitNames = new Map(unitOptions.filter((unit) => unit._id).map((unit) => [unit._id, unit.name]));
  const userNames = new Map(userOptions.filter((user) => user._id).map((user) => [user._id, user.name]));

  const tasks: CorrespondenceTaskItem[] = rawTasks
    .map((task) => {
      const correspondenceId = refId(task.correspondence);
      const correspondence = correspondenceMap.get(correspondenceId);
      return {
        _id: String(task._id ?? ""),
        action: task.action,
        status: task.status,
        instruction: task.instruction,
        dueDate: dateIso(task.dueDate),
        readAt: dateIso(task.readAt),
        createdAt: dateIso(task.createdAt),
        isUrgent: Boolean(task.isUrgent),
        isBlocking: Boolean(task.isBlocking),
        correspondenceId,
        correspondenceNumber: correspondence?.number,
        correspondenceSubject: correspondence?.subject,
        correspondenceStatus: correspondence?.status,
        correspondenceConfidentiality: correspondence?.confidentiality,
        fromUnitName: unitNames.get(refId(task.fromUnit)),
        fromUserName: userNames.get(refId(task.fromUser)),
        toUnitName: unitNames.get(refId(task.toUnit)),
        toUserName: userNames.get(refId(task.toUser)),
      };
    })
    .filter((task) => task._id && task.correspondenceId);

  return (
    <div className="space-y-6">
      {header}
      <CorrespondenceTasks tasks={tasks} basePath={basePath} nowMs={NOW_MS} />
    </div>
  );
}
