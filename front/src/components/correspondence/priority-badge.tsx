import { Flag } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  PRIORITY_LABELS,
  PRIORITY_TONES,
  labelOf,
  toneClass,
  toneOf,
} from "@/lib/correspondence-labels";

interface PriorityBadgeProps {
  priority?: string;
  showIcon?: boolean;
  className?: string;
}

export function CorrespondencePriorityBadge({ priority, showIcon = true, className }: PriorityBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("gap-1 text-[11px] font-medium", toneClass(toneOf(PRIORITY_TONES, priority)), className)}
    >
      {showIcon && <Flag className="size-3.5" aria-hidden="true" />}
      {labelOf(PRIORITY_LABELS, priority, priority || "—")}
    </Badge>
  );
}
