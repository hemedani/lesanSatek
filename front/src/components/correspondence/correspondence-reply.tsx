"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodV4Resolver } from "@/lib/zod-v4-resolver";
import { z } from "zod";
import { ArrowRight, Info, Loader2, Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { DocumentEditor } from "@/components/correspondence/document-editor";
import { AttachmentPicker } from "@/components/correspondence/attachment-picker";
import { reply } from "@/app/actions/correspondence/reply";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { sanitizeHtml, sanitizedText } from "@/lib/sanitize-html";

const replySchema = z.object({
  subject: z.string().min(1, "موضوع پاسخ الزامی است"),
  content: z
    .string()
    .refine((value) => Boolean(sanitizedText(value)), "متن پاسخ الزامی است"),
  attachmentIds: z.array(z.string()),
});

type ReplyValues = z.infer<typeof replySchema>;

interface ReplyOriginal {
  _id: string;
  number?: string;
  subject?: string;
  direction?: string;
}

interface CorrespondenceReplyProps {
  original: ReplyOriginal;
  basePath: string;
}

export function CorrespondenceReply({ original, basePath }: CorrespondenceReplyProps) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const allowLeaveRef = useRef(false);

  const form = useForm<ReplyValues>({
    resolver: zodV4Resolver(replySchema),
    defaultValues: {
      subject: original.subject ? `پاسخ: ${original.subject}` : "پاسخ",
      content: "",
      attachmentIds: [],
    },
  });

  const isDirty = form.formState.isDirty;
  const isSendableReply = original.direction === "incoming";

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!isDirty || allowLeaveRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const handleBack = () => {
    if (isDirty && !allowLeaveRef.current) {
      const confirmed = window.confirm("تغییرات ذخیره‌نشده از بین می‌رود. ادامه می‌دهید؟");
      if (!confirmed) return;
    }
    allowLeaveRef.current = true;
    router.push(`${basePath}/${original._id}`);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    void form.handleSubmit(submit)(event);
  };

  const submit = async (data: ReplyValues) => {
    setSaving(true);
    try {
      const result = await reply({
        _id: original._id,
        subject: data.subject.trim(),
        content: sanitizeHtml(data.content),
        attachmentIds: data.attachmentIds,
      });

      if (result.success && result.body?._id) {
        allowLeaveRef.current = true;
        toast.success(
          isSendableReply
            ? "پاسخ ایجاد شد و پس از ارسال، مکاتبه اصلی پاسخ‌داده‌شده می‌شود."
            : "پیش‌نویس پاسخ داخلی ایجاد شد.",
        );
        router.push(`${basePath}/${result.body._id}`);
        return;
      }

      toast.error(mapCorrespondenceError(result.body?.message));
    } catch {
      toast.error("خطا در ایجاد پاسخ");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="پاسخ به مکاتبه"
        description={
          original.number
            ? `پاسخ به مکاتبه شماره ${original.number}`
            : "متن پاسخ خود را بنویسید."
        }
      >
        <Button type="button" variant="ghost" onClick={handleBack} className="gap-2">
          <ArrowRight className="size-5" aria-hidden="true" />
          بازگشت به مکاتبه
        </Button>
      </PageHeader>

      {!isSendableReply && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3 text-body-sm text-amber-200"
        >
          <Info className="mt-0.5 size-5 shrink-0 text-amber-400" aria-hidden="true" />
          <p className="leading-7">
            پاسخ به مکاتبه خروجی یا داخلی به‌صورت یک پیش‌نویس داخلی ایجاد می‌شود و قابل ارسال
            نیست. فقط پاسخ به مکاتبه ورودی می‌تواند پس از تأیید ارسال شود.
          </p>
        </div>
      )}

      <Card variant="glass">
        <CardContent className="pt-2">
          <Form {...form}>
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <FormField
                control={form.control}
                name="subject"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      موضوع <span className="text-ember">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ""} placeholder="موضوع پاسخ" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="content"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      متن پاسخ <span className="text-ember">*</span>
                    </FormLabel>
                    <FormControl>
                      <DocumentEditor
                        value={field.value ?? ""}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        placeholder="متن پاسخ را وارد کنید..."
                        ariaLabel="متن پاسخ"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="attachmentIds"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>پیوست‌ها</FormLabel>
                    <AttachmentPicker
                      value={field.value ?? []}
                      onChange={field.onChange}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-steel-border/20 pt-4">
                <Button type="button" variant="ghost" onClick={handleBack} disabled={saving}>
                  انصراف
                </Button>
                <Button type="submit" disabled={saving} className="min-w-36 gap-2">
                  {saving ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="size-4" aria-hidden="true" />
                  )}
                  ایجاد پاسخ
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
