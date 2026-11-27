import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { get } from "@/app/actions/correspondence/get";
import { CorrespondenceEdit } from "@/components/correspondence/correspondence-edit";
import type { CorrespondenceDocument } from "@/components/correspondence/document-types";

const EDIT_PROJECTION = {
  _id: 1,
  subject: 1,
  summary: 1,
  content: 1,
  type: 1,
  status: 1,
  priority: 1,
  confidentiality: 1,
  keywords: 1,
  referenceNumber: 1,
  dueDate: 1,
  direction: 1,
  number: 1,
};

interface CorrespondenceEditPageProps {
  id: string;
  basePath: string;
  backLabel: string;
}

export async function CorrespondenceEditPage({ id, basePath, backLabel }: CorrespondenceEditPageProps) {
  const result = await get({ _id: id }, EDIT_PROJECTION);
  const doc = result.success
    ? Array.isArray(result.body)
      ? ((result.body[0] ?? null) as CorrespondenceDocument | null)
      : ((result.body ?? null) as CorrespondenceDocument | null)
    : null;

  if (!doc) {
    return (
      <Card variant="glass">
        <CardContent className="flex items-start gap-3 py-6">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
          <p className="text-body-sm text-fog">
            مکاتبه یافت نشد یا دسترسی ندارید.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (doc.status !== "Draft") {
    return (
      <div className="space-y-4">
        <PageHeader title="ویرایش مکاتبه" description="تنها پیش‌نویس‌ها قابل ویرایش هستند" />
        <Card variant="glass">
          <CardContent className="flex items-start gap-3 py-6">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden="true" />
            <p className="text-body-sm text-fog">این مکاتبه دیگر پیش‌نویس نیست و قابل ویرایش نمی‌باشد.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <CorrespondenceEdit doc={doc} basePath={basePath} backLabel={backLabel} />;
}
