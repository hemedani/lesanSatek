import { CorrespondenceReplyPage } from "@/components/correspondence/reply-page";

export default async function UnitHeadCorrespondenceReplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceReplyPage
      id={id}
      basePath="/unit-head/correspondence"
      backLabel="صندوق مکاتبات واحد"
    />
  );
}
