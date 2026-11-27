import { FileText } from "lucide-react";

import { sanitizeHtml, sanitizedText } from "@/lib/sanitize-html";

interface CorrespondenceDocumentBodyProps {
  content?: string;
  className?: string;
}

export function CorrespondenceDocumentBody({ content, className }: CorrespondenceDocumentBodyProps) {
  const html = sanitizeHtml(content);

  if (!sanitizedText(content)) {
    return (
      <div
        className={
          "flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-steel-border/35 bg-white/[0.015] px-6 py-12 text-center"
        }
      >
        <FileText className="size-9 text-fog/45" aria-hidden="true" />
        <p className="text-body-sm text-fog/70">متنی برای این مکاتبه ثبت نشده است.</p>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={[
        "break-words text-body leading-8 text-moonlight",
        "[&_p]:mb-4 [&_p:last-child]:mb-0",
        "[&_h2]:mb-3 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-glacier [&_h2:first-child]:mt-0",
        "[&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-glacier [&_h3:first-child]:mt-0",
        "[&_ul]:mb-4 [&_ul]:list-disc [&_ul]:ps-6",
        "[&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:ps-6",
        "[&_li]:mb-1.5 [&_li]:ps-1",
        "[&_strong]:font-semibold [&_strong]:text-glacier",
        "[&_em]:italic",
        "[&_u]:underline [&_u]:underline-offset-4",
        "[&_s]:line-through [&_s]:opacity-70",
        "[&_blockquote]:my-4 [&_blockquote]:border-s-2 [&_blockquote]:border-electric-iris/40 [&_blockquote]:ps-4 [&_blockquote]:text-fog",
        "[&_a]:text-frost-link [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-glacier",
        "[&_div]:mb-3",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
