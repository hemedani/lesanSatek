import { CorrespondenceDocumentPage } from "@/components/correspondence/document-page";

export default async function OrgHeadCorrespondenceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceDocumentPage
      id={id}
      basePath="/orghead/correspondence"
      backLabel="مکاتبات سازمان"
    />
  );
}
