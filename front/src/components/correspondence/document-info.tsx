import Link from "next/link";
import { Info } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CONFIDENTIALITY_LABELS,
  DIRECTION_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  labelOf,
} from "@/lib/correspondence-labels";
import { formatJalaliDate, formatJalaliDateTime } from "@/lib/correspondence-format";
import {
  personDisplayName,
  type CorrespondenceDocument,
} from "@/components/correspondence/document-types";

interface CorrespondenceDocumentInfoProps {
  doc: CorrespondenceDocument;
  basePath: string;
}

interface InfoRow {
  label: string;
  value?: string;
  ltr?: boolean;
  href?: string;
}

function InfoList({ rows }: { rows: InfoRow[] }) {
  const visible = rows.filter((row) => row.value);
  if (visible.length === 0) {
    return <p className="text-body-sm text-fog/60">اطلاعات تکمیلی ثبت نشده است.</p>;
  }

  return (
    <dl className="space-y-3">
      {visible.map((row) => (
        <div key={row.label} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3">
          <dt className="text-caption text-fog/55">{row.label}</dt>
          <dd className="min-w-0 break-words text-body-sm text-moonlight">
            {row.href ? (
              <Link
                href={row.href}
                className="inline-flex max-w-full items-center gap-1 text-frost-link underline-offset-4 hover:underline"
              >
                {row.value}
              </Link>
            ) : (
              <span
                dir={row.ltr ? "ltr" : undefined}
                className={row.ltr ? "inline-block max-w-full truncate font-mono text-[12px]" : undefined}
                title={row.value}
              >
                {row.value}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CorrespondenceDocumentInfo({ doc, basePath }: CorrespondenceDocumentInfoProps) {
  const generalRows: InfoRow[] = [
    {
      label: "نوع مکاتبه",
      value: labelOf(TYPE_LABELS, doc.type, doc.type),
    },
    {
      label: "جهت",
      value: labelOf(DIRECTION_LABELS, doc.direction, doc.direction),
    },
    {
      label: "وضعیت",
      value: labelOf(STATUS_LABELS, doc.status, doc.status),
    },
    {
      label: "اولویت",
      value: labelOf(PRIORITY_LABELS, doc.priority, doc.priority),
    },
    {
      label: "محرمانگی",
      value: labelOf(CONFIDENTIALITY_LABELS, doc.confidentiality, doc.confidentiality),
    },
    {
      label: "دسته‌بندی",
      value: doc.category?.name,
    },
    {
      label: "قالب",
      value: doc.template?.name,
    },
    {
      label: "شماره ارجاع",
      value: doc.referenceNumber,
      ltr: true,
    },
  ];

  const peopleRows: InfoRow[] = [
    {
      label: "سازنده",
      value: doc.createdBy ? personDisplayName(doc.createdBy) : undefined,
    },
    {
      label: "واحد فرستنده",
      value: doc.senderUnit?.name,
    },
    {
      label: "واحد مالک",
      value: doc.ownerUnit?.name,
    },
    {
      label: "مسئول اقدام",
      value: doc.assignedTo ? personDisplayName(doc.assignedTo) : undefined,
    },
    {
      label: "در پاسخ به",
      value: doc.replyTo
        ? `${doc.replyTo.number ? `#${doc.replyTo.number} ` : ""}${doc.replyTo.subject || ""}`.trim()
        : undefined,
      href: doc.replyTo?._id ? `${basePath}/${doc.replyTo._id}` : undefined,
    },
  ];

  const dateRows: InfoRow[] = [
    {
      label: "تاریخ ثبت",
      value: doc.registeredAt ? formatJalaliDateTime(doc.registeredAt) : undefined,
    },
    {
      label: "تاریخ ارسال",
      value: doc.sentAt ? formatJalaliDateTime(doc.sentAt) : undefined,
    },
    {
      label: "تاریخ دریافت",
      value: doc.receivedAt ? formatJalaliDateTime(doc.receivedAt) : undefined,
    },
    {
      label: "مهلت اقدام",
      value: doc.dueDate ? formatJalaliDate(doc.dueDate) : undefined,
    },
    {
      label: "تاریخ تکمیل",
      value: doc.completedAt ? formatJalaliDateTime(doc.completedAt) : undefined,
    },
    {
      label: "تاریخ بایگانی",
      value: doc.archivedAt ? formatJalaliDateTime(doc.archivedAt) : undefined,
    },
    {
      label: "آخرین اقدام",
      value: doc.lastActionAt ? formatJalaliDateTime(doc.lastActionAt) : undefined,
    },
  ];

  const keywordRows: InfoRow[] = doc.keywords?.length
    ? [{ label: "کلیدواژه‌ها", value: doc.keywords.join("، ") }]
    : [];

  const threadRows: InfoRow[] = doc.threadKey
    ? [{ label: "کلید رشته", value: doc.threadKey, ltr: true }]
    : [];

  return (
    <Card variant="glass">
      <CardHeader className="border-b border-steel-border/15">
        <CardTitle className="flex items-center gap-2 text-body-sm">
          <Info className="size-4 text-frost-link" aria-hidden="true" />
          اطلاعات مکاتبه
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5 pt-1">
        <InfoList rows={generalRows} />
        <div className="border-t border-steel-border/15 pt-4">
          <h3 className="mb-3 text-caption font-medium text-fog/60">افراد و واحدها</h3>
          <InfoList rows={peopleRows} />
        </div>
        <div className="border-t border-steel-border/15 pt-4">
          <h3 className="mb-3 text-caption font-medium text-fog/60">زمان‌ها</h3>
          <InfoList rows={dateRows} />
        </div>
        {(keywordRows.length > 0 || threadRows.length > 0) && (
          <div className="border-t border-steel-border/15 pt-4">
            <InfoList rows={[...keywordRows, ...threadRows]} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
