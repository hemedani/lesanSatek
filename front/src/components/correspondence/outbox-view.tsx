import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { getOutbox } from "@/app/actions/correspondence/getOutbox";
import {
  DIRECTION,
  PRIORITY,
  STATUS,
  TYPE,
  type CorrespondenceStatus,
  type Direction,
  type Priority,
  type CorrespondenceType,
} from "@/lib/correspondence-labels";
import { mapCorrespondenceError } from "@/lib/correspondence-errors";
import { buildQuery, firstParam, withQuery } from "@/lib/correspondence-url";
import type { CorrespondenceListItem } from "@/components/correspondence/letter-card";
import { CorrespondenceLetterList } from "@/components/correspondence/correspondence-letter-list";
import { OutboxFilters, type OutboxFilterValues } from "@/components/correspondence/outbox-filters";

const LIMIT = 12;

interface OutboxViewProps {
  basePath: string;
  title: string;
  description: string;
  searchParams: { [key: string]: string | string[] | undefined };
  actions?: ReactNode;
}

function valid<T extends string>(values: readonly T[], value: string): T | "" {
  return (values as readonly string[]).includes(value) ? (value as T) : "";
}

function parseDate(value: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export async function CorrespondenceOutboxView({
  basePath,
  title,
  description,
  searchParams,
  actions,
}: OutboxViewProps) {
  const page = Math.max(1, Number(firstParam(searchParams.page)) || 1);
  const status = valid(STATUS, firstParam(searchParams.status));
  const direction = valid(DIRECTION, firstParam(searchParams.direction));
  const type = valid(TYPE, firstParam(searchParams.type));
  const priority = valid(PRIORITY, firstParam(searchParams.priority));
  const fromDate = firstParam(searchParams.fromDate);
  const toDate = firstParam(searchParams.toDate);

  const result = await getOutbox({
    page,
    limit: LIMIT,
    ...(status ? { status: [status as CorrespondenceStatus] } : {}),
    ...(direction ? { direction: direction as Direction } : {}),
    ...(type ? { type: type as CorrespondenceType } : {}),
    ...(priority ? { priority: priority as Priority } : {}),
    ...(parseDate(fromDate) ? { fromDate: parseDate(fromDate) } : {}),
    ...(parseDate(toDate) ? { toDate: parseDate(toDate) } : {}),
  });

  const body = result.success && result.body
    ? (result.body as { items?: CorrespondenceListItem[]; total?: number })
    : null;
  const items = body?.items ?? [];
  const total = body?.total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));

  const queryValues = {
    status,
    direction,
    type,
    priority,
    fromDate,
    toDate,
  };

  const prevUrl =
    page > 1
      ? withQuery(basePath, buildQuery({ ...queryValues, page: page - 1 }))
      : "";
  const nextUrl =
    page < totalPages
      ? withQuery(basePath, buildQuery({ ...queryValues, page: page + 1 }))
      : "";

  const filterValues: OutboxFilterValues = {
    ...queryValues,
    page,
  };

  const errorMessage =
    !result.success && result.body?.message
      ? mapCorrespondenceError(result.body.message)
      : "";

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description}>
        {actions}
      </PageHeader>

      <OutboxFilters basePath={basePath} values={filterValues} />

      {errorMessage ? (
        <div className="rounded-xl border border-ember/20 bg-ember/[0.06] px-5 py-4 text-body-sm text-ember">
          {errorMessage}
        </div>
      ) : (
        <CorrespondenceLetterList items={items} basePath={basePath} emptyVariant="outbox" />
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
