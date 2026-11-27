import { CorrespondenceOutboxView } from "@/components/correspondence/outbox-view";

export default async function RequestsCorrespondenceOutboxPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceOutboxView
      basePath="/requests/correspondence/outbox"
      title="صندوق خروجی مکاتبات"
      description="مکاتباتی که شما ایجاد یا ارسال کرده‌اید"
      searchParams={resolved}
    />
  );
}
