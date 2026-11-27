import { CorrespondenceInboxView } from "@/components/correspondence/inbox-view";

export default async function UnitHeadCorrespondencePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;

  return (
    <CorrespondenceInboxView
      basePath="/unit-head/correspondence"
      title="مکاتبات واحد"
      description="مکاتبات مرتبط با واحد شما و اقدامات در انتظار"
      searchParams={resolved}
    />
  );
}
