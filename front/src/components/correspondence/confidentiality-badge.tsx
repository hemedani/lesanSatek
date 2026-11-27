import { Lock, ShieldAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  CONFIDENTIALITY_LABELS,
  CONFIDENTIALITY_TONES,
  labelOf,
  toneClass,
  toneOf,
} from "@/lib/correspondence-labels";

interface ConfidentialityBadgeProps {
  confidentiality?: string;
  className?: string;
}

export function CorrespondenceConfidentialityBadge({
  confidentiality,
  className,
}: ConfidentialityBadgeProps) {
  const Icon =
    confidentiality === "Secret" ? ShieldAlert : confidentiality === "Confidential" ? Lock : null;

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 text-[11px] font-medium",
        toneClass(toneOf(CONFIDENTIALITY_TONES, confidentiality)),
        className,
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {labelOf(CONFIDENTIALITY_LABELS, confidentiality, confidentiality || "—")}
    </Badge>
  );
}
