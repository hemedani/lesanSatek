import { CorrespondenceDocumentPage } from "@/components/correspondence/document-page";

export default async function UnitHeadCorrespondenceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceDocumentPage
      id={id}
      basePath="/unit-head/correspondence"
      backLabel="صندوق مکاتبات واحد"
    />
  );
}
