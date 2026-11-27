import { CorrespondenceReplyPage } from "@/components/correspondence/reply-page";

export default async function OrgHeadCorrespondenceReplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceReplyPage
      id={id}
      basePath="/orghead/correspondence"
      backLabel="مکاتبات سازمان"
    />
  );
}
