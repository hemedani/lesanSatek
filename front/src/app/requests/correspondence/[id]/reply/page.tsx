import { CorrespondenceReplyPage } from "@/components/correspondence/reply-page";

export default async function RequestsCorrespondenceReplyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <CorrespondenceReplyPage
      id={id}
      basePath="/requests/correspondence"
      backLabel="صندوق ورودی"
    />
  );
}
