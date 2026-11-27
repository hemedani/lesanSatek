import { CorrespondenceEditPage } from "@/components/correspondence/correspondence-edit-page";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function adminCorrespondenceEditRoute({ params }: PageProps) {
  const { id } = await params;
  return <CorrespondenceEditPage id={id} basePath="/admin/correspondence" backLabel="مکاتبات" />;
}
