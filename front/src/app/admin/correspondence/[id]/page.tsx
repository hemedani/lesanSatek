import { CorrespondenceDocumentPage } from "@/components/correspondence/document-page";

export default async function AdminCorrespondenceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceDocumentPage
      id={id}
      basePath="/admin/correspondence"
      backLabel="مدیریت مکاتبات"
    />
  );
}
