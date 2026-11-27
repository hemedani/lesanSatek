import { Skeleton } from "@/components/ui/skeleton";

export function CorrespondenceTasksLoading() {
  return (
    <div className="space-y-6">
      <div className="mb-8 space-y-2.5 border-b border-steel-border/30 pb-5">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72" />
      </div>
      {Array.from({ length: 3 }).map((_, group) => (
        <div key={group} className="space-y-3">
          <Skeleton className="h-5 w-28" />
          <div className="grid gap-3 lg:grid-cols-2">
            {Array.from({ length: 2 }).map((__, index) => (
              <div key={index} className="glass-card space-y-3 rounded-xl p-4">
                <div className="flex gap-2">
                  <Skeleton className="h-5 w-16 rounded-md" />
                  <Skeleton className="h-5 w-20 rounded-md" />
                </div>
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-3 w-40" />
                <div className="flex gap-2 border-t border-steel-border/20 pt-3">
                  <Skeleton className="h-9 w-24 rounded-lg" />
                  <Skeleton className="h-9 w-24 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
