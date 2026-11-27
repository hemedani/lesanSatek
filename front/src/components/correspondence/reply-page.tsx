import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { AccessDenied } from "@/components/auth/access-denied";
import { get } from "@/app/actions/correspondence/get";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { CorrespondenceReply } from "@/components/correspondence/correspondence-reply";

interface CorrespondenceReplyPageProps {
  id: string;
  basePath: string;
  backLabel: string;
}

function isForbidden(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("forbidden") ||
    lower.includes("you cant do this") ||
    lower.includes("دسترسی")
  );
}

export async function CorrespondenceReplyPage({
  id,
  basePath,
  backLabel,
}: CorrespondenceReplyPageProps) {
  const result = await get(
    { _id: id },
    {
      _id: 1,
      number: 1,
      subject: 1,
      direction: 1,
      status: 1,
      type: 1,
      confidentiality: 1,
    },
  );

  const rawMessage = (!result.success && result.body?.message) || "مکاتبه یافت نشد.";
  const message = mapCorrespondenceError(rawMessage);

  if (!result.success || !result.body?.[0]) {
    if (isForbidden(rawMessage)) {
      return <AccessDenied message={message} backHref={basePath} backLabel={backLabel} />;
    }

    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <AlertTriangle className="size-10 text-ember" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-glacier">امکان پاسخ به مکاتبه وجود ندارد</h1>
        <p className="text-body-sm leading-7 text-fog">{message}</p>
        <Link href={`${basePath}/${id}`}>
          <Button variant="outline">بازگشت به مکاتبه</Button>
        </Link>
      </div>
    );
  }

  return <CorrespondenceReply original={result.body[0]} basePath={basePath} />;
}
