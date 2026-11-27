import Link from "next/link";
import { AlertTriangle, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AccessDenied } from "@/components/auth/access-denied";
import { get } from "@/app/actions/correspondence/get";
import { getTimeline } from "@/app/actions/correspondence/getTimeline";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { CorrespondenceDocumentWorkspace } from "@/components/correspondence/document-workspace";
import type {
  CorrespondenceDocument,
  CorrespondenceTimeline,
} from "@/components/correspondence/document-types";

const DOCUMENT_PROJECTION = {
  _id: 1,
  number: 1,
  referenceNumber: 1,
  direction: 1,
  type: 1,
  status: 1,
  priority: 1,
  confidentiality: 1,
  subject: 1,
  summary: 1,
  content: 1,
  language: 1,
  keywords: 1,
  sender: 1,
  recipients: 1,
  registeredAt: 1,
  sentAt: 1,
  receivedAt: 1,
  dueDate: 1,
  completedAt: 1,
  archivedAt: 1,
  threadKey: 1,
  ai: 1,
  lastActionAt: 1,
  createdAt: 1,
  updatedAt: 1,
  organization: { _id: 1, name: 1 },
  createdBy: { _id: 1, first_name: 1, last_name: 1, position: 1 },
  senderUnit: { _id: 1, name: 1 },
  ownerUnit: { _id: 1, name: 1 },
  assignedTo: { _id: 1, first_name: 1, last_name: 1 },
  category: { _id: 1, name: 1 },
  template: { _id: 1, name: 1 },
  replyTo: { _id: 1, number: 1, subject: 1 },
  attachments: { _id: 1, name: 1, mimeType: 1, type: 1, alt_text: 1 },
  tags: { _id: 1, name: 1 },
  readByUsers: { _id: 1 },
};

const TIMELINE_PROJECTION = {
  _id: 1,
  history: 1,
  routings: {
    _id: 1,
    action: 1,
    status: 1,
    sequence: 1,
    instruction: 1,
    dueDate: 1,
    isUrgent: 1,
    isBlocking: 1,
    readAt: 1,
    decidedAt: 1,
    completedAt: 1,
    comment: 1,
    createdAt: 1,
    fromUnit: { _id: 1, name: 1 },
    fromUser: { _id: 1, first_name: 1, last_name: 1 },
    toUnit: { _id: 1, name: 1 },
    toUser: { _id: 1, first_name: 1, last_name: 1 },
  },
  signatures: {
    _id: 1,
    role: 1,
    status: 1,
    order: 1,
    comment: 1,
    signedAt: 1,
    createdAt: 1,
    user: { _id: 1, first_name: 1, last_name: 1 },
    unit: { _id: 1, name: 1 },
  },
  links: {
    _id: 1,
    entityType: 1,
    entityId: 1,
    relation: 1,
    autoCreated: 1,
    note: 1,
    createdAt: 1,
  },
  notifications: {
    _id: 1,
    channel: 1,
    status: 1,
    title: 1,
    body: 1,
    readAt: 1,
    createdAt: 1,
  },
};

interface CorrespondenceDocumentPageProps {
  id: string;
  basePath: string;
  backLabel: string;
}

function isForbiddenError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("forbidden") ||
    lower.includes("you cant do this") ||
    lower.includes("دسترسی") ||
    lower.includes("not authorized")
  );
}

function DocumentError({ message, basePath }: { message: string; basePath: string }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-ember/10">
        <AlertTriangle className="size-8 text-ember" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold text-glacier">دریافت مکاتبه ناموفق بود</h1>
      <p className="max-w-md text-body-sm leading-7 text-fog">{message}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <Link href={basePath}>
          <Button variant="outline" className="gap-1.5">
            <ChevronRight className="size-4" aria-hidden="true" />
            بازگشت به فهرست
          </Button>
        </Link>
      </div>
    </div>
  );
}

export async function CorrespondenceDocumentPage({
  id,
  basePath,
  backLabel,
}: CorrespondenceDocumentPageProps) {
  const [documentResult, timelineResult] = await Promise.all([
    get({ _id: id }, DOCUMENT_PROJECTION),
    getTimeline({ _id: id }, TIMELINE_PROJECTION),
  ]);

  const rawMessage =
    (!documentResult.success && documentResult.body?.message) || "مکاتبه یافت نشد.";
  const message = mapCorrespondenceError(rawMessage);

  if (!documentResult.success || !documentResult.body?.[0]) {
    if (isForbiddenError(rawMessage)) {
      return (
        <AccessDenied message={message} backHref={basePath} backLabel={backLabel} />
      );
    }
    return <DocumentError message={message} basePath={basePath} />;
  }

  const doc = documentResult.body[0] as CorrespondenceDocument;
  const timeline =
    timelineResult.success && timelineResult.body
      ? (timelineResult.body as CorrespondenceTimeline)
      : ({ correspondence: doc } satisfies CorrespondenceTimeline);

  return (
    <CorrespondenceDocumentWorkspace
      doc={doc}
      timeline={timeline}
      basePath={basePath}
      backLabel={backLabel}
    />
  );
}
