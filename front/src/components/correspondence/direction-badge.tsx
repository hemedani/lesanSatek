import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  DIRECTION_LABELS,
  DIRECTION_TONES,
  labelOf,
  toneClass,
  toneOf,
} from "@/lib/correspondence-labels";

const ICONS: Record<string, LucideIcon> = {
  incoming: ArrowDownLeft,
  outgoing: ArrowUpRight,
  internal: ArrowLeftRight,
};

interface DirectionBadgeProps {
  direction?: string;
  className?: string;
}

export function CorrespondenceDirectionBadge({ direction, className }: DirectionBadgeProps) {
  const Icon = (direction && ICONS[direction]) || ArrowLeftRight;

  return (
    <Badge
      variant="outline"
      className={cn("gap-1 text-[11px] font-medium", toneClass(toneOf(DIRECTION_TONES, direction)), className)}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {labelOf(DIRECTION_LABELS, direction, direction || "—")}
    </Badge>
  );
}
