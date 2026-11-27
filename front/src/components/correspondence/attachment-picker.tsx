"use client";

import { useRef, useState } from "react";
import { FileText, Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { uploadAttachment } from "@/app/actions/file/uploadAttachment";
import { formatFileSize } from "@/lib/correspondence-format";

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const DEFAULT_MAX_FILES = 10;

interface AttachmentItem {
  _id: string;
  name?: string;
  size?: number;
  mimeType?: string;
}

interface AttachmentPickerProps {
  value?: string[];
  onChange: (ids: string[]) => void;
  initialItems?: AttachmentItem[];
  maxFiles?: number;
  disabled?: boolean;
}

export function AttachmentPicker({
  value = [],
  onChange,
  initialItems = [],
  maxFiles = DEFAULT_MAX_FILES,
  disabled = false,
}: AttachmentPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<AttachmentItem[]>(initialItems);
  const [uploading, setUploading] = useState(false);

  const remaining = Math.max(0, maxFiles - items.length);

  const handleSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) return;

    if (remaining === 0) {
      toast.error(`حداکثر ${maxFiles.toLocaleString("fa-IR")} پیوست مجاز است.`);
      return;
    }

    const accepted = selected.slice(0, remaining);
    if (selected.length > remaining) {
      toast.error(`فقط ${remaining.toLocaleString("fa-IR")} فایل دیگر قابل افزودن است.`);
    }

    setUploading(true);
    let nextItems = items;
    let failed = 0;

    for (const file of accepted) {
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`«${file.name}» بزرگ‌تر از ۱۵ مگابایت است.`);
        failed += 1;
        continue;
      }

      const formData = new FormData();
      formData.append("file", file);

      const result = await uploadAttachment(formData);
      if (result.success && result.body?._id) {
        nextItems = [
          ...nextItems,
          {
            _id: result.body._id,
            name: result.body.name ?? file.name,
            size: result.body.size ?? file.size,
            mimeType: result.body.mimeType ?? file.type,
          },
        ];
        setItems(nextItems);
      } else {
        failed += 1;
        toast.error(result.body?.message || `آپلود «${file.name}» ناموفق بود.`);
      }
    }

    setUploading(false);
    if (nextItems.length > items.length) {
      onChange(nextItems.map((item) => item._id));
    }
    if (failed === 0 && nextItems.length > items.length) {
      toast.success("پیوست‌ها افزوده شدند.");
    }
  };

  const remove = (id: string) => {
    const next = items.filter((item) => item._id !== id);
    setItems(next);
    onChange(next.map((item) => item._id));
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        multiple
        className="sr-only"
        onChange={handleSelect}
        disabled={disabled || uploading}
        aria-label="انتخاب فایل پیوست"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading || remaining === 0}
          className="gap-2"
        >
          {uploading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="size-4" aria-hidden="true" />
          )}
          افزودن پیوست
        </Button>
        <span className="text-caption text-fog/55">
          {items.length.toLocaleString("fa-IR")} از {maxFiles.toLocaleString("fa-IR")} فایل · حداکثر ۱۵ مگابایت
        </span>
      </div>

      {items.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((item) => (
            <li
              key={item._id}
              className="flex min-w-0 items-center gap-2 rounded-lg border border-steel-border/25 bg-white/[0.025] px-3 py-2"
            >
              <FileText className="size-4 shrink-0 text-frost-link" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm text-moonlight" title={item.name}>
                  {item.name || "پیوست"}
                </p>
                <p className="text-caption text-fog/55">{formatFileSize(item.size)}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-fog hover:text-ember"
                onClick={() => remove(item._id)}
                disabled={disabled || uploading}
                aria-label={`حذف پیوست ${item.name || ""}`}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {value.length !== items.length && (
        <p className="text-caption text-fog/45" role="status">
          در حال هم‌زمان‌سازی پیوست‌ها...
        </p>
      )}
    </div>
  );
}
