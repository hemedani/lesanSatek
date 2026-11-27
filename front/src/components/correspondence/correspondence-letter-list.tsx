"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import {
  CorrespondenceLetterCard,
  type CorrespondenceListItem,
} from "@/components/correspondence/letter-card";
import { CorrespondenceEmpty } from "@/components/correspondence/correspondence-empty";
import { CorrespondenceBulkActions } from "@/components/correspondence/correspondence-bulk-actions";

const TERMINAL_STATUSES = new Set(["Completed", "Rejected", "Archived", "Cancelled"]);
const SESSION_NOW = Date.now();

interface CorrespondenceLetterListProps {
  items: CorrespondenceListItem[];
  basePath: string;
  showUnread?: boolean;
  unreadOnly?: boolean;
  emptyVariant?: "inbox" | "outbox" | "drafts" | "search";
}

export function CorrespondenceLetterList({
  items,
  basePath,
  showUnread = false,
  unreadOnly = false,
  emptyVariant = "inbox",
}: CorrespondenceLetterListProps) {
  const userId = useAuthStore((state) => state.user?._id);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  if (items.length === 0) {
    return <CorrespondenceEmpty variant={emptyVariant} />;
  }

  const itemIds = new Set(items.map((item) => item._id));
  const activeSelectedIds = [...selected].filter((id) => itemIds.has(id));
  const allSelected = activeSelectedIds.length === items.length;

  const toggleSelection = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map((item) => item._id)));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={toggleAll}>
          {allSelected ? "لغو انتخاب همه" : "انتخاب همه"}
        </Button>
      </div>

      <CorrespondenceBulkActions
        selectedIds={activeSelectedIds}
        onDone={() => setSelected(new Set())}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {items.map((item) => {
        const readers = item.readByUsers ?? [];
        const unread = unreadOnly
          ? true
          : readers.length > 0 && userId
            ? !readers.some((reader) => reader._id === userId)
            : readers.length === 0
              ? showUnread
              : false;
        const overdue =
          !!item.dueDate &&
          !TERMINAL_STATUSES.has(item.status ?? "") &&
          new Date(item.dueDate).getTime() < SESSION_NOW;

        return (
          <CorrespondenceLetterCard
            key={item._id}
            item={item}
            href={`${basePath}/${item._id}`}
            unread={showUnread && unread}
            overdue={overdue}
            selectable
            selected={selected.has(item._id)}
            onToggle={toggleSelection}
          />
        );
      })}
      </div>
    </div>
  );
}
