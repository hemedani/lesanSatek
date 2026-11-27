import type { ElementType } from "react";
import {
  ClipboardList,
  FileEdit,
  FileSearch,
  Inbox,
  MailOpen,
  Send,
} from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";

type CorrespondenceEmptyVariant =
  | "inbox"
  | "outbox"
  | "drafts"
  | "tasks"
  | "reports"
  | "search";

const PRESETS: Record<
  CorrespondenceEmptyVariant,
  { icon: ElementType; title: string; description: string }
> = {
  inbox: {
    icon: Inbox,
    title: "صندوق ورودی خالی است",
    description: "هنوز مکاتبه‌ای برای شما در صندوق ورودی ثبت نشده است.",
  },
  outbox: {
    icon: Send,
    title: "صندوق خروجی خالی است",
    description: "مکاتبه‌ای که شما فرستاده یا ایجاد کرده باشید وجود ندارد.",
  },
  drafts: {
    icon: FileEdit,
    title: "پیش‌نویسی وجود ندارد",
    description: "هنوز مکاتبه‌ای را به‌صورت پیش‌نویس ذخیره نکرده‌اید.",
  },
  tasks: {
    icon: ClipboardList,
    title: "وظیفه‌ای در انتظار شما نیست",
    description: "در حال حاضر ارجاع یا امضای بازِ نیازمند اقدام ندارید.",
  },
  reports: {
    icon: FileSearch,
    title: "داده‌ای برای گزارش وجود ندارد",
    description: "در بازه انتخابی، مکاتبه‌ای برای نمایش پیدا نشد.",
  },
  search: {
    icon: MailOpen,
    title: "مکاتبه‌ای یافت نشد",
    description: "با تغییر فیلترها یا پاک کردن جستجو، مکاتبه موردنظر را پیدا کنید.",
  },
};

interface CorrespondenceEmptyProps {
  variant: CorrespondenceEmptyVariant;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function CorrespondenceEmpty({
  variant,
  title,
  description,
  action,
  className,
}: CorrespondenceEmptyProps) {
  const preset = PRESETS[variant];

  return (
    <EmptyState
      icon={preset.icon}
      title={title || preset.title}
      description={description || preset.description}
      action={action}
      className={className}
    />
  );
}
