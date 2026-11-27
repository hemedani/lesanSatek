"use client";

import { useRouter } from "next/navigation";
import { ArrowDownWideNarrow, CalendarRange, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { FilterSelect } from "@/components/ui/filter-select";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import {
  DIRECTION,
  DIRECTION_LABELS,
  PRIORITY,
  PRIORITY_LABELS,
  STATUS,
  STATUS_LABELS,
  TYPE,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";
import { buildQuery, withQuery } from "@/lib/correspondence-url";

export interface OutboxFilterValues {
  status: string;
  direction: string;
  type: string;
  priority: string;
  fromDate: string;
  toDate: string;
  page: number;
}

interface OutboxFiltersProps {
  basePath: string;
  values: OutboxFilterValues;
}

function toOptions<T extends string>(
  values: readonly T[],
  labels: Record<T, string>,
): { value: string; label: string }[] {
  return values.map((value) => ({ value, label: labels[value] }));
}

export function OutboxFilters({ basePath, values }: OutboxFiltersProps) {
  const router = useRouter();

  const go = (next: Partial<OutboxFilterValues>) => {
    const merged = { ...values, ...next, page: 1 };
    const query = buildQuery({
      status: merged.status,
      direction: merged.direction,
      type: merged.type,
      priority: merged.priority,
      fromDate: merged.fromDate,
      toDate: merged.toDate,
      page: merged.page > 1 ? merged.page : undefined,
    });
    router.push(withQuery(basePath, query));
  };

  const reset = () => router.push(basePath);

  const hasFilters = Boolean(
    values.status ||
      values.direction ||
      values.type ||
      values.priority ||
      values.fromDate ||
      values.toDate,
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-steel-border/20 bg-graphite-plate/20 p-3 backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-2.5">
        <FilterSelect
          icon={ArrowDownWideNarrow}
          placeholder="وضعیت"
          value={values.status}
          onValueChange={(value) => go({ status: value ?? "" })}
          options={toOptions(STATUS, STATUS_LABELS)}
          ariaLabel="فیلتر وضعیت"
        />
        <FilterSelect
          placeholder="جهت"
          value={values.direction}
          onValueChange={(value) => go({ direction: value ?? "" })}
          options={toOptions(DIRECTION, DIRECTION_LABELS)}
          ariaLabel="فیلتر جهت"
        />
        <FilterSelect
          placeholder="نوع"
          value={values.type}
          onValueChange={(value) => go({ type: value ?? "" })}
          options={toOptions(TYPE, TYPE_LABELS)}
          ariaLabel="فیلتر نوع"
        />
        <FilterSelect
          placeholder="اولویت"
          value={values.priority}
          onValueChange={(value) => go({ priority: value ?? "" })}
          options={toOptions(PRIORITY, PRIORITY_LABELS)}
          ariaLabel="فیلتر اولویت"
        />
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={reset} className="gap-1.5">
            <RotateCcw className="size-3.5" />
            پاک کردن
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-52 flex-1 flex-col gap-1.5 sm:max-w-64">
          <span className="inline-flex items-center gap-1.5 text-caption text-fog">
            <CalendarRange className="size-3.5" />
            از تاریخ
          </span>
          <JalaliDatePicker
            date={values.fromDate ? new Date(values.fromDate) : undefined}
            onSelect={(date) => go({ fromDate: date ? date.toISOString() : "" })}
            placeholder="انتخاب تاریخ شروع"
          />
        </div>
        <div className="flex min-w-52 flex-1 flex-col gap-1.5 sm:max-w-64">
          <span className="inline-flex items-center gap-1.5 text-caption text-fog">
            <CalendarRange className="size-3.5" />
            تا تاریخ
          </span>
          <JalaliDatePicker
            date={values.toDate ? new Date(values.toDate) : undefined}
            onSelect={(date) => go({ toDate: date ? date.toISOString() : "" })}
            placeholder="انتخاب تاریخ پایان"
          />
        </div>
      </div>
    </div>
  );
}
