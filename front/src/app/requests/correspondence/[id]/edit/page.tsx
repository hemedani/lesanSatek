import { CorrespondenceEditPage } from "@/components/correspondence/correspondence-edit-page";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function requestsCorrespondenceEditRoute({ params }: PageProps) {
  const { id } = await params;
  return <CorrespondenceEditPage id={id} basePath="/requests/correspondence" backLabel="مکاتبات من" />;
}
