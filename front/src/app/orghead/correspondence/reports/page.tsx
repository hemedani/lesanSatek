import { CorrespondenceReportsPage } from "@/components/correspondence/reports/correspondence-reports-page";

export default async function OrgHeadCorrespondenceReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const resolved = await searchParams;
  return (
    <CorrespondenceReportsPage
      basePath="/orghead/correspondence/reports"
      searchParams={{
        from: typeof resolved.from === "string" ? resolved.from : undefined,
        to: typeof resolved.to === "string" ? resolved.to : undefined,
        org: typeof resolved.org === "string" ? resolved.org : undefined,
      }}
    />
  );
}
