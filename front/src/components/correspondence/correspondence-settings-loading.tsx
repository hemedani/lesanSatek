import { Skeleton } from "@/components/ui/skeleton";

export function CorrespondenceSettingsLoading() {
  return (
    <div className="space-y-6">
      <div className="mb-8 space-y-2.5 border-b border-steel-border/30 pb-5">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Skeleton className="h-11 w-full rounded-lg" />
      <div className="grid gap-3 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="glass-card space-y-3 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-14 rounded-md" />
            </div>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-48" />
            <div className="flex gap-2 border-t border-steel-border/20 pt-3">
              <Skeleton className="h-9 w-24 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
