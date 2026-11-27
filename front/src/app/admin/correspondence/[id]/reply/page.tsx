import { CorrespondenceReplyPage } from "@/components/correspondence/reply-page";

export default async function AdminCorrespondenceReplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceReplyPage
      id={id}
      basePath="/admin/correspondence"
      backLabel="مدیریت مکاتبات"
    />
  );
}
