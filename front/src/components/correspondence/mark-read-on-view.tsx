"use client";

import { useEffect, useRef } from "react";

import { markRead } from "@/app/actions/correspondence/markRead";

interface MarkReadOnViewProps {
  correspondenceId: string;
}

export function MarkReadOnView({ correspondenceId }: MarkReadOnViewProps) {
  const requested = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (requested.current) return;
      requested.current = true;
      void markRead({ _id: correspondenceId }).catch(() => undefined);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [correspondenceId]);

  return null;
}
