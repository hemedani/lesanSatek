import { CorrespondenceDocumentPage } from "@/components/correspondence/document-page";

export default async function RequestsCorrespondenceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceDocumentPage
      id={id}
      basePath="/requests/correspondence"
      backLabel="صندوق ورودی"
    />
  );
}
