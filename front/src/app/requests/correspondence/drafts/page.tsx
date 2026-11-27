import { CorrespondenceDraftsView } from "@/components/correspondence/drafts-view";

export default async function RequestsCorrespondenceDraftsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceDraftsView
      basePath="/requests/correspondence/drafts"
      title="پیش‌نویس‌های مکاتبات"
      description="مکاتبات ذخیره‌شده که هنوز ثبت و شماره‌گذاری نشده‌اند"
      searchParams={resolved}
    />
  );
}
