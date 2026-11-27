import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { getInbox } from "@/app/actions/correspondence/getInbox";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { buildQuery, firstParam, withQuery } from "@/lib/correspondence-url";
import type { CorrespondenceListItem } from "@/components/correspondence/letter-card";
import { CorrespondenceLetterList } from "@/components/correspondence/correspondence-letter-list";

const LIMIT = 12;

interface DraftsViewProps {
  basePath: string;
  title: string;
  description: string;
  searchParams: { [key: string]: string | string[] | undefined };
}

export async function CorrespondenceDraftsView({
  basePath,
  title,
  description,
  searchParams,
}: DraftsViewProps) {
  const page = Math.max(1, Number(firstParam(searchParams.page)) || 1);

  const result = await getInbox({ page, limit: LIMIT, filter: "drafts" });

  const body = result.success && result.body
    ? (result.body as { items?: CorrespondenceListItem[]; total?: number })
    : null;
  const items = body?.items ?? [];
  const total = body?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  const prevUrl =
    page > 1 ? withQuery(basePath, buildQuery({ page: page - 1 })) : "";
  const nextUrl =
    page < totalPages ? withQuery(basePath, buildQuery({ page: page + 1 })) : "";

  const errorMessage =
    !result.success && result.body?.message
      ? mapCorrespondenceError(result.body.message)
      : "";

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />

      {errorMessage ? (
        <div className="rounded-xl border border-ember/20 bg-ember/[0.06] px-5 py-4 text-body-sm text-ember">
          {errorMessage}
        </div>
      ) : (
        <CorrespondenceLetterList items={items} basePath={basePath} emptyVariant="drafts" />
      )}

      {(prevUrl || nextUrl) && (
        <Pagination
          prevUrl={prevUrl}
          nextUrl={nextUrl}
          page={page}
          totalPages={totalPages}
          className="border-t border-steel-border/15 pt-2"
        />
      )}
    </div>
  );
}
