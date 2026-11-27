import {
  Building2,
  CalendarClock,
  CalendarDays,
  FileText,
  Hash,
  Lock,
  Paperclip,
  ShieldAlert,
  Tags as TagsIcon,
  UserRound,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  RECIPIENT_KIND_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  labelOf,
} from "@/lib/correspondence-labels";
import { formatFileSize, formatJalaliDate } from "@/lib/correspondence-format";
import { sanitizedText } from "@/lib/sanitize-html";
import { CorrespondenceConfidentialityBadge } from "@/components/correspondence/confidentiality-badge";
import { CorrespondenceDirectionBadge } from "@/components/correspondence/direction-badge";
import { CorrespondencePriorityBadge } from "@/components/correspondence/priority-badge";
import { CorrespondenceStatusBadge } from "@/components/correspondence/status-badge";
import { CorrespondenceDocumentBody } from "@/components/correspondence/document-body";
import {
  personDisplayName,
  type CorrespondenceDocument,
  type CorrespondenceFile,
  type CorrespondenceRecipient,
} from "@/components/correspondence/document-types";

interface CorrespondenceDocumentSheetProps {
  doc: CorrespondenceDocument;
  readOnly?: boolean;
  includeBody?: boolean;
  includeAttachments?: boolean;
}

function senderLabel(doc: CorrespondenceDocument): string {
  const external = doc.sender?.external;
  const person = [doc.createdBy?.first_name, doc.createdBy?.last_name]
    .filter(Boolean)
    .join(" ");
  return doc.senderUnit?.name || external?.organizationName || external?.name || person || "ثبت نشده";
}

function recipientLabel(recipient: CorrespondenceRecipient): string {
  const external = recipient.external;
  const name = external?.organizationName || external?.name;
  if (name) return name;
  if (recipient.userId) return "کاربر داخلی";
  if (recipient.unitId) return "واحد داخلی";
  return "گیرنده";
}

function MetaItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-fog/50" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-caption text-fog/55">{label}</dt>
        <dd className="truncate text-body-sm text-moonlight" title={value}>
          {value}
        </dd>
      </div>
    </div>
  );
}

export function CorrespondenceAttachments({ attachments }: { attachments?: CorrespondenceFile[] }) {
  if (!attachments || attachments.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-steel-border/30 bg-white/[0.015] px-4 py-8 text-center text-body-sm text-fog/60">
        پیوستی برای این مکاتبه ثبت نشده است.
      </div>
    );
  }

  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {attachments.map((attachment) => (
        <li
          key={attachment._id}
          className="flex min-w-0 items-center gap-3 rounded-xl border border-steel-border/25 bg-white/[0.025] px-3.5 py-2.5"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-electric-iris/10 text-frost-link">
            <FileText className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm text-moonlight" title={attachment.name}>
              {attachment.name || "پیوست"}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-fog/55">
              <span dir="ltr" className="truncate">
                {attachment.mimeType || "نامشخص"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatFileSize(attachment.size)}</span>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CorrespondenceDocumentSheet({
  doc,
  readOnly = false,
  includeBody = true,
  includeAttachments = true,
}: CorrespondenceDocumentSheetProps) {
  const isSecret = doc.confidentiality === "Secret";
  const sender = senderLabel(doc);
  const recipients = doc.recipients ?? [];
  const summaryText = doc.summary || sanitizedText(doc.content).slice(0, 220);

  return (
    <article className="space-y-4">
      {isSecret && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-4 py-3 text-body-sm text-rose-200"
        >
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-rose-400" aria-hidden="true" />
          <div>
            <p className="font-medium text-rose-300">مکاتبه سری</p>
            <p className="mt-0.5 text-rose-200/80">
              اشتراک‌گذاری و دستیار هوش مصنوعی برای این مکاتبه غیرفعال است. دسترسی تنها برای
              مشارکت‌کنندگان مجاز است.
            </p>
          </div>
        </div>
      )}

      <Card variant="glass" className="overflow-hidden [--card-spacing:0]">
        <header className="border-b border-steel-border/20 bg-white/[0.025] px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 rounded-md border border-steel-border/40 bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-fog"
            >
              <Hash className="size-3" aria-hidden="true" />
              {doc.number || "بدون شماره"}
            </span>
            <CorrespondenceStatusBadge status={doc.status} />
            <CorrespondenceDirectionBadge direction={doc.direction} />
            <CorrespondenceConfidentialityBadge confidentiality={doc.confidentiality} />
            {doc.priority && doc.priority !== "Normal" && (
              <CorrespondencePriorityBadge priority={doc.priority} />
            )}
            {readOnly && (
              <Badge
                variant="outline"
                className="gap-1 border-steel-border/40 bg-white/5 text-[11px] text-fog/80"
              >
                <Lock className="size-3.5" aria-hidden="true" />
                فقط خواندنی
              </Badge>
            )}
          </div>

          <h1 className="mt-3 break-words text-xl font-medium leading-relaxed text-glacier sm:text-2xl">
            {doc.subject || "بدون موضوع"}
          </h1>

          {summaryText && (
            <p className="mt-2 max-w-3xl text-body-sm leading-7 text-fog/75">{summaryText}</p>
          )}

          {readOnly && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-steel-border/30 bg-white/[0.03] px-2.5 py-1 text-caption text-fog/70">
              <Lock className="size-3.5" aria-hidden="true" />
              وضعیت «{labelOf(STATUS_LABELS, doc.status, doc.status || "—")}» فقط قابل مشاهده است.
            </p>
          )}

          <dl className="mt-5 grid gap-x-6 gap-y-3.5 border-t border-steel-border/15 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <MetaItem
              icon={FileText}
              label="نوع"
              value={labelOf(TYPE_LABELS, doc.type, doc.type || "—")}
            />
            <MetaItem
              icon={Building2}
              label="فرستنده"
              value={sender}
            />
            <MetaItem
              icon={UserRound}
              label="مسئول اقدام"
              value={doc.assignedTo ? personDisplayName(doc.assignedTo) : "تعیین نشده"}
            />
            <MetaItem
              icon={CalendarDays}
              label="تاریخ ثبت"
              value={formatJalaliDate(doc.registeredAt || doc.createdAt)}
            />
            <MetaItem
              icon={CalendarClock}
              label="مهلت اقدام"
              value={doc.dueDate ? formatJalaliDate(doc.dueDate) : "بدون مهلت"}
            />
            <MetaItem
              icon={Building2}
              label="واحد مالک"
              value={doc.ownerUnit?.name || "تعیین نشده"}
            />
          </dl>

          {recipients.length > 0 && (
            <div className="mt-4 border-t border-steel-border/15 pt-4">
              <p className="text-caption text-fog/55">گیرندگان</p>
              <ul className="mt-2 flex flex-wrap items-center gap-1.5">
                {recipients.map((recipient, index) => (
                  <li key={`${recipient.kind || "to"}-${recipient.unitId || recipient.userId || index}`}>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-steel-border/30 bg-white/[0.03] px-2 py-1 text-caption text-fog/80">
                      <span className="text-[10px] text-frost-link/80">
                        {labelOf(RECIPIENT_KIND_LABELS, recipient.kind, "گیرنده")}
                      </span>
                      <span className="text-moonlight">{recipientLabel(recipient)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {doc.tags && doc.tags.length > 0 && (
            <ul className="mt-3 flex flex-wrap items-center gap-1.5">
              {doc.tags.map((tag, index) => (
                <li key={tag._id || `${tag.name}-${index}`}>
                  <span className="inline-flex items-center gap-1 rounded-md border border-electric-iris/20 bg-electric-iris/[0.07] px-2 py-0.5 text-[11px] text-frost-link">
                    <TagsIcon className="size-3" aria-hidden="true" />
                    {tag.name || "برچسب"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </header>

        {includeBody && (
          <div className="px-5 py-6 sm:px-6">
            <CorrespondenceDocumentBody content={doc.content} />
          </div>
        )}

        {includeAttachments && (
          <footer className="border-t border-steel-border/20 px-5 py-5 sm:px-6">
            <h2 className="mb-3 flex items-center gap-2 text-body-sm font-medium text-glacier">
              <Paperclip className="size-4 text-fog/60" aria-hidden="true" />
              پیوست‌ها
              {doc.attachments && doc.attachments.length > 0 && (
                <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] text-fog/70">
                  {doc.attachments.length.toLocaleString("fa-IR")}
                </span>
              )}
            </h2>
            <CorrespondenceAttachments attachments={doc.attachments} />
          </footer>
        )}
      </Card>
    </article>
  );
}
