import { CorrespondenceEditPage } from "@/components/correspondence/correspondence-edit-page";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function unit_headCorrespondenceEditRoute({ params }: PageProps) {
  const { id } = await params;
  return <CorrespondenceEditPage id={id} basePath="/unit-head/correspondence" backLabel="مکاتبات واحد" />;
}
