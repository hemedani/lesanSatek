import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  STATUS_LABELS,
  STATUS_TONES,
  labelOf,
  toneClass,
  toneOf,
} from "@/lib/correspondence-labels";

interface StatusBadgeProps {
  status?: string;
  className?: string;
}

export function CorrespondenceStatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("text-[11px] font-medium", toneClass(toneOf(STATUS_TONES, status)), className)}
    >
      {labelOf(STATUS_LABELS, status, status || "—")}
    </Badge>
  );
}
