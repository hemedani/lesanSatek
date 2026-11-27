import { CorrespondenceInboxView } from "@/components/correspondence/inbox-view";

export default async function OrgHeadCorrespondencePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceInboxView
      basePath="/orghead/correspondence"
      title="مکاتبات سازمان"
      description="مکاتبات سازمان و اقدامات در انتظار رئیس سازمان"
      searchParams={resolved}
    />
  );
}
