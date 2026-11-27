import { Skeleton } from "@/components/ui/skeleton";

export function CorrespondenceComposeLoading() {
  return (
    <div className="space-y-6">
      <div className="mb-8 space-y-2.5 border-b border-steel-border/30 pb-5">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      {Array.from({ length: 3 }).map((_, section) => (
        <div key={section} className="glass-card space-y-4 rounded-xl p-6">
          <Skeleton className="h-5 w-40" />
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((__, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ))}
          </div>
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}
