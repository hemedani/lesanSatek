import Link from "next/link";
import { ChevronRight, Info, Paperclip, ScrollText, Workflow } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { HelpLauncher } from "@/components/help/help-launcher";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isReadOnly } from "@/lib/correspondence-state";
import { CorrespondenceDocumentBody } from "@/components/correspondence/document-body";
import {
  CorrespondenceAttachments,
  CorrespondenceDocumentSheet,
} from "@/components/correspondence/document-sheet";
import { CorrespondenceDocumentInfo } from "@/components/correspondence/document-info";
import { CorrespondenceDocumentTimeline } from "@/components/correspondence/document-timeline";
import { MarkReadOnView } from "@/components/correspondence/mark-read-on-view";
import { CorrespondenceActions } from "@/components/correspondence/correspondence-actions";
import { CorrespondenceSignaturePanel } from "@/components/correspondence/signature-panel";
import type {
  CorrespondenceDocument,
  CorrespondenceTimeline,
} from "@/components/correspondence/document-types";

interface CorrespondenceDocumentWorkspaceProps {
  doc: CorrespondenceDocument;
  timeline: CorrespondenceTimeline;
  basePath: string;
  backLabel: string;
}

export function CorrespondenceDocumentWorkspace({
  doc,
  timeline,
  basePath,
  backLabel,
}: CorrespondenceDocumentWorkspaceProps) {
  const readOnly = isReadOnly(doc);

  return (
    <div className="space-y-5">
      <MarkReadOnView correspondenceId={doc._id} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={basePath}
          className="inline-flex items-center gap-1.5 rounded-md text-body-sm text-fog/70 outline-none transition-colors hover:text-frost-link focus-visible:ring-2 focus-visible:ring-electric-iris/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
          بازگشت به {backLabel}
        </Link>
        <div className="flex items-center gap-2">
          <HelpLauncher topicId="correspondence-lifecycle" tooltip="راهنمای گردش مکاتبه" />
          <CorrespondenceActions doc={doc} basePath={basePath} />
        </div>
      </div>

      <div className="lg:hidden">
        <CorrespondenceDocumentSheet
          doc={doc}
          readOnly={readOnly}
          includeBody={false}
          includeAttachments={false}
        />
      </div>

      <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-6">
        <CorrespondenceDocumentSheet doc={doc} readOnly={readOnly} />
        <aside className="space-y-4 lg:sticky lg:top-6">
          <CorrespondenceDocumentInfo doc={doc} basePath={basePath} />
          <CorrespondenceSignaturePanel signatures={timeline.signatures} />
          <CorrespondenceDocumentTimeline timeline={timeline} />
        </aside>
      </div>

      <Tabs defaultValue="text" className="lg:hidden" dir="rtl">
        <TabsList variant="line" className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="text" className="gap-1.5">
            <ScrollText className="size-4" aria-hidden="true" />
            متن
          </TabsTrigger>
          <TabsTrigger value="timeline" className="gap-1.5">
            <Workflow className="size-4" aria-hidden="true" />
            گردش کار
          </TabsTrigger>
          <TabsTrigger value="attachments" className="gap-1.5">
            <Paperclip className="size-4" aria-hidden="true" />
            پیوست‌ها
          </TabsTrigger>
          <TabsTrigger value="info" className="gap-1.5">
            <Info className="size-4" aria-hidden="true" />
            اطلاعات
          </TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="pt-4">
          <Card variant="glass">
            <CardContent>
              <CorrespondenceDocumentBody content={doc.content} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="timeline" className="pt-4">
          <CorrespondenceDocumentTimeline timeline={timeline} />
        </TabsContent>

        <TabsContent value="attachments" className="pt-4">
          <Card variant="glass">
            <CardContent>
              <CorrespondenceAttachments attachments={doc.attachments} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="info" className="pt-4">
          <div className="space-y-4">
            <CorrespondenceDocumentInfo doc={doc} basePath={basePath} />
            <CorrespondenceSignaturePanel signatures={timeline.signatures} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
