import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/page-header";
import { HelpLauncher } from "@/components/help/help-launcher";
import { Pagination } from "@/components/ui/pagination";
import { getInbox } from "@/app/actions/correspondence/getInbox";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { buildQuery, firstParam, readCount, withQuery } from "@/lib/correspondence-url";
import type { CorrespondenceListItem } from "@/components/correspondence/letter-card";
import {
  CorrespondenceTabs,
  INBOX_FILTERS,
  type CorrespondenceInboxFilter,
} from "@/components/correspondence/correspondence-tabs";
import { CorrespondenceLetterList } from "@/components/correspondence/correspondence-letter-list";

const LIMIT = 12;

interface InboxViewProps {
  basePath: string;
  title: string;
  description: string;
  searchParams: { [key: string]: string | string[] | undefined };
  actions?: ReactNode;
}

function parseFilter(value: string): CorrespondenceInboxFilter {
  return INBOX_FILTERS.some((filter) => filter.value === value)
    ? (value as CorrespondenceInboxFilter)
    : "all";
}

export async function CorrespondenceInboxView({
  basePath,
  title,
  description,
  searchParams,
  actions,
}: InboxViewProps) {
  const page = Math.max(1, Number(firstParam(searchParams.page)) || 1);
  const filter = parseFilter(firstParam(searchParams.filter, "all"));

  const [listResult, allResult, unreadResult, overdueResult, pendingResult, draftsResult] =
    await Promise.all([
      getInbox({ page, limit: LIMIT, filter }),
      getInbox({ page: 1, limit: 1, filter: "all" }),
      getInbox({ page: 1, limit: 1, filter: "unread" }),
      getInbox({ page: 1, limit: 1, filter: "overdue" }),
      getInbox({ page: 1, limit: 1, filter: "pendingSignature" }),
      getInbox({ page: 1, limit: 1, filter: "drafts" }),
    ]);

  const body = listResult.success && listResult.body
    ? (listResult.body as { items?: CorrespondenceListItem[]; total?: number })
    : null;
  const items = body?.items ?? [];
  const total = body?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  const counts: Record<CorrespondenceInboxFilter, number> = {
    all: readCount(allResult.body),
    unread: readCount(unreadResult.body),
    overdue: readCount(overdueResult.body),
    pendingSignature: readCount(pendingResult.body),
    drafts: readCount(draftsResult.body),
  };

  const prevUrl =
    page > 1
      ? withQuery(basePath, buildQuery({ filter: filter === "all" ? undefined : filter, page: page - 1 }))
      : "";
  const nextUrl =
    page < totalPages
      ? withQuery(basePath, buildQuery({ filter: filter === "all" ? undefined : filter, page: page + 1 }))
      : "";

  const errorMessage =
    !listResult.success && listResult.body?.message
      ? mapCorrespondenceError(listResult.body.message)
      : "";

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description}>
        {actions}
        <HelpLauncher topicId="correspondence-inbox" tooltip="راهنمای صندوق مکاتبات" />
      </PageHeader>

      <CorrespondenceTabs basePath={basePath} active={filter} counts={counts} />

      {errorMessage ? (
        <div className="rounded-xl border border-ember/20 bg-ember/[0.06] px-5 py-4 text-body-sm text-ember">
          {errorMessage}
        </div>
      ) : (
        <CorrespondenceLetterList
          items={items}
          basePath={basePath}
          showUnread
          unreadOnly={filter === "unread"}
          emptyVariant={filter === "drafts" ? "drafts" : filter === "all" ? "inbox" : "search"}
        />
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
