import { CorrespondenceInboxView } from "@/components/correspondence/inbox-view";

export default async function AdminCorrespondencePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceInboxView
      basePath="/admin/correspondence"
      title="همه مکاتبات"
      description="مدیریت و پیگیری تمام مکاتبات سازمان"
      searchParams={resolved}
    />
  );
}
