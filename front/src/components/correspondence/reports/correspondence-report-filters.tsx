"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";

interface CorrespondenceReportFiltersProps {
  basePath: string;
  from?: string;
  to?: string;
  /** Kept in the URL so a bypass role does not lose the chosen organization. */
  org?: string;
}

function toDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function CorrespondenceReportFilters({ basePath, from, to, org }: CorrespondenceReportFiltersProps) {
  const router = useRouter();
  const [fromDate, setFromDate] = useState<Date | undefined>(toDate(from));
  const [toDateValue, setToDateValue] = useState<Date | undefined>(toDate(to));

  const apply = () => {
    const params = new URLSearchParams();
    if (org) params.set("org", org);
    if (fromDate) params.set("from", fromDate.toISOString());
    if (toDateValue) params.set("to", toDateValue.toISOString());
    const query = params.toString();
    router.replace(query ? `${basePath}?${query}` : basePath);
  };

  const reset = () => {
    setFromDate(undefined);
    setToDateValue(undefined);
    router.replace(org ? `${basePath}?org=${org}` : basePath);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-steel-border/30 bg-white/[0.02] p-4 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-1.5">
        <p className="text-caption text-fog/70">از تاریخ</p>
        <JalaliDatePicker date={fromDate} onSelect={setFromDate} placeholder="انتخاب تاریخ شروع" />
      </div>
      <div className="flex-1 space-y-1.5">
        <p className="text-caption text-fog/70">تا تاریخ</p>
        <JalaliDatePicker date={toDateValue} onSelect={setToDateValue} placeholder="انتخاب تاریخ پایان" />
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" onClick={apply} className="gap-1.5">
          <Search className="size-4" aria-hidden="true" />
          اعمال بازه
        </Button>
        <Button type="button" variant="ghost" onClick={reset} className="gap-1.5">
          <RotateCcw className="size-4" aria-hidden="true" />
          پاک‌سازی
        </Button>
      </div>
    </div>
  );
}
