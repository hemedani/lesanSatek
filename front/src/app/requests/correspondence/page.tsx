import { CorrespondenceInboxView } from "@/components/correspondence/inbox-view";

export default async function RequestsCorrespondencePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceInboxView
      basePath="/requests/correspondence"
      title="صندوق ورودی مکاتبات"
      description="مکاتبات ورودی، خوانده‌نشده و در انتظار اقدام شما"
      searchParams={resolved}
    />
  );
}
