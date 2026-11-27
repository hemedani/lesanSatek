export const DIRECTION = ["incoming", "outgoing", "internal"] as const;
export const TYPE = [
  "letter",
  "memorandum",
  "directive",
  "circular",
  "report",
  "request",
  "complaint",
  "notification",
  "other",
] as const;
export const STATUS = [
  "Draft",
  "Registered",
  "InProgress",
  "PendingSignature",
  "Approved",
  "Sent",
  "Received",
  "Replied",
  "Completed",
  "Rejected",
  "Archived",
  "Cancelled",
] as const;
export const PRIORITY = ["Low", "Normal", "High", "Urgent"] as const;
export const CONFIDENTIALITY = ["Public", "Internal", "Confidential", "Secret"] as const;
export const PARTY_KIND = ["internal", "external"] as const;
export const RECIPIENT_KIND = ["to", "cc", "bcc"] as const;
export const ROUTING_ACTION = [
  "refer",
  "cc",
  "review",
  "approve",
  "sign",
  "reply",
  "resolve",
  "complete",
  "return",
] as const;
export const ROUTING_STATUS = [
  "pending",
  "in_progress",
  "done",
  "rejected",
  "cancelled",
  "overdue",
] as const;
export const SIGNATURE_ROLE = ["author", "reviewer", "approver", "signer", "witness"] as const;
export const SIGNATURE_STATUS = ["pending", "signed", "rejected"] as const;
export const TEMPLATE_VARIABLE_TYPE = ["text", "number", "date", "boolean", "entity"] as const;
export const RULE_TRIGGER = [
  "on_create",
  "on_register",
  "on_receive",
  "on_refer",
  "on_status_change",
  "on_event",
  "scheduled",
] as const;
export const RULE_CONDITION_FIELD = [
  "event",
  "direction",
  "type",
  "priority",
  "confidentiality",
  "subject",
  "content",
  "summary",
  "keyword",
  "senderName",
  "senderUnitId",
  "organizationId",
  "relatedEntityType",
  "relatedEntityId",
  "amount",
  "attachmentCount",
] as const;
export const RULE_CONDITION_OPERATOR = [
  "equals",
  "not_equals",
  "contains",
  "starts_with",
  "ends_with",
  "in",
  "gt",
  "lt",
  "exists",
  "regex",
] as const;
export const RULE_ACTION_TYPE = [
  "assign_unit",
  "assign_user",
  "set_priority",
  "set_category",
  "add_tag",
  "link_entity",
  "notify",
  "request_approval",
  "request_signature",
  "auto_reply",
  "archive",
] as const;
export const LINK_ENTITY_TYPE = [
  "purchasingRequest",
  "tender",
  "tenderOffer",
  "purchaseOrderItem",
  "budgetLine",
  "budgetAllocation",
  "budgetEncumbrance",
  "paymentOrder",
  "goodsReceipt",
  "inventory",
  "stockMovement",
  "consumption",
  "store",
  "wareModel",
  "ware",
  "account",
  "journalEntry",
  "journalEntryLine",
  "costCenter",
  "fiscalYear",
  "unit",
  "user",
  "organization",
  "other",
] as const;
export const LINK_RELATION = [
  "reference",
  "created_from",
  "related_to",
  "approval_request",
  "payment_request",
  "procurement_request",
  "budget_request",
  "inventory_check",
  "accounting_reference",
] as const;
export const NOTIFICATION_CHANNEL = ["in_app", "email", "sms"] as const;
export const NOTIFICATION_STATUS = ["pending", "sent", "read", "failed"] as const;

export type Direction = (typeof DIRECTION)[number];
export type CorrespondenceType = (typeof TYPE)[number];
export type CorrespondenceStatus = (typeof STATUS)[number];
export type Priority = (typeof PRIORITY)[number];
export type Confidentiality = (typeof CONFIDENTIALITY)[number];
export type PartyKind = (typeof PARTY_KIND)[number];
export type RecipientKind = (typeof RECIPIENT_KIND)[number];
export type RoutingAction = (typeof ROUTING_ACTION)[number];
export type RoutingStatus = (typeof ROUTING_STATUS)[number];
export type SignatureRole = (typeof SIGNATURE_ROLE)[number];
export type SignatureStatus = (typeof SIGNATURE_STATUS)[number];
export type TemplateVariableType = (typeof TEMPLATE_VARIABLE_TYPE)[number];
export type RuleTrigger = (typeof RULE_TRIGGER)[number];
export type RuleConditionField = (typeof RULE_CONDITION_FIELD)[number];
export type RuleConditionOperator = (typeof RULE_CONDITION_OPERATOR)[number];
export type RuleActionType = (typeof RULE_ACTION_TYPE)[number];
export type LinkEntityType = (typeof LINK_ENTITY_TYPE)[number];
export type LinkRelation = (typeof LINK_RELATION)[number];
export type NotificationChannel = (typeof NOTIFICATION_CHANNEL)[number];
export type NotificationStatus = (typeof NOTIFICATION_STATUS)[number];

export type CorrespondenceTone = "iris" | "amber" | "emerald" | "rose" | "fog" | "sky";

export const TONE_CLASSES: Record<CorrespondenceTone, string> = {
  iris: "bg-electric-iris/10 text-electric-iris border-electric-iris/20",
  amber: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  emerald: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  rose: "bg-rose-500/10 text-rose-400 border-rose-500/20",
  fog: "bg-white/5 text-fog/70 border-steel-border/40",
  sky: "bg-sky-500/10 text-sky-400 border-sky-500/20",
};

export const DIRECTION_LABELS: Record<Direction, string> = {
  incoming: "ورودی",
  outgoing: "خروجی",
  internal: "داخلی",
};

export const DIRECTION_TONES: Record<Direction, CorrespondenceTone> = {
  incoming: "emerald",
  outgoing: "sky",
  internal: "iris",
};

export const TYPE_LABELS: Record<CorrespondenceType, string> = {
  letter: "نامه",
  memorandum: "یادداشت اداری",
  directive: "دستورالعمل",
  circular: "بخشنامه",
  report: "گزارش",
  request: "درخواست",
  complaint: "شکایت",
  notification: "اطلاعیه",
  other: "سایر",
};

export const TYPE_TONES: Record<CorrespondenceType, CorrespondenceTone> = {
  letter: "sky",
  memorandum: "iris",
  directive: "amber",
  circular: "amber",
  report: "emerald",
  request: "iris",
  complaint: "rose",
  notification: "sky",
  other: "fog",
};

export const STATUS_LABELS: Record<CorrespondenceStatus, string> = {
  Draft: "پیش‌نویس",
  Registered: "ثبت‌شده",
  InProgress: "در جریان",
  PendingSignature: "در انتظار امضا",
  Approved: "تأییدشده",
  Sent: "ارسال‌شده",
  Received: "دریافت‌شده",
  Replied: "پاسخ داده‌شده",
  Completed: "تکمیل‌شده",
  Rejected: "ردشده",
  Archived: "بایگانی‌شده",
  Cancelled: "لغوشده",
};

export const STATUS_TONES: Record<CorrespondenceStatus, CorrespondenceTone> = {
  Draft: "fog",
  Registered: "sky",
  InProgress: "iris",
  PendingSignature: "amber",
  Approved: "emerald",
  Sent: "sky",
  Received: "emerald",
  Replied: "emerald",
  Completed: "emerald",
  Rejected: "rose",
  Archived: "fog",
  Cancelled: "fog",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  Low: "کم",
  Normal: "عادی",
  High: "زیاد",
  Urgent: "فوری",
};

export const PRIORITY_TONES: Record<Priority, CorrespondenceTone> = {
  Low: "fog",
  Normal: "sky",
  High: "amber",
  Urgent: "rose",
};

export const CONFIDENTIALITY_LABELS: Record<Confidentiality, string> = {
  Public: "عمومی",
  Internal: "داخلی",
  Confidential: "محرمانه",
  Secret: "سری",
};

export const CONFIDENTIALITY_TONES: Record<Confidentiality, CorrespondenceTone> = {
  Public: "fog",
  Internal: "sky",
  Confidential: "amber",
  Secret: "rose",
};

export const PARTY_KIND_LABELS: Record<PartyKind, string> = {
  internal: "داخلی",
  external: "خارجی",
};

export const RECIPIENT_KIND_LABELS: Record<RecipientKind, string> = {
  to: "گیرنده اصلی",
  cc: "رونوشت",
  bcc: "رونوشت مخفی",
};

export const RECIPIENT_KIND_TONES: Record<RecipientKind, CorrespondenceTone> = {
  to: "iris",
  cc: "sky",
  bcc: "fog",
};

export const HISTORY_ACTION_LABELS: Record<string, string> = {
  created: "ایجاد",
  registered: "ثبت و شماره‌گذاری",
  sent: "ارسال",
  received: "دریافت",
  referred: "ارجاع",
  assigned: "تخصیص",
  replied: "پاسخ",
  signed: "امضا",
  signature_rejected: "رد امضا",
  completed: "تکمیل",
  archived: "بایگانی",
  cancelled: "لغو",
  status_changed: "تغییر وضعیت",
  marked_read: "مشاهده",
  updated: "ویرایش",
  linked: "پیوند موجودیت",
};

export function historyActionLabel(action?: string): string {
  if (!action) return "رویداد";
  return HISTORY_ACTION_LABELS[action] ?? action;
}

export const ROUTING_ACTION_LABELS: Record<RoutingAction, string> = {
  refer: "ارجاع",
  cc: "اطلاع",
  review: "بررسی",
  approve: "تأیید",
  sign: "امضا",
  reply: "پاسخ",
  resolve: "رفع",
  complete: "تکمیل",
  return: "بازگرداندن",
};

export const ROUTING_ACTION_TONES: Record<RoutingAction, CorrespondenceTone> = {
  refer: "sky",
  cc: "fog",
  review: "amber",
  approve: "emerald",
  sign: "iris",
  reply: "iris",
  resolve: "emerald",
  complete: "emerald",
  return: "rose",
};

export const ROUTING_STATUS_LABELS: Record<RoutingStatus, string> = {
  pending: "در انتظار",
  in_progress: "در حال انجام",
  done: "انجام‌شده",
  rejected: "ردشده",
  cancelled: "لغوشده",
  overdue: "دارای تأخیر",
};

export const ROUTING_STATUS_TONES: Record<RoutingStatus, CorrespondenceTone> = {
  pending: "amber",
  in_progress: "iris",
  done: "emerald",
  rejected: "rose",
  cancelled: "fog",
  overdue: "rose",
};

export const SIGNATURE_ROLE_LABELS: Record<SignatureRole, string> = {
  author: "نگارنده",
  reviewer: "بازبین",
  approver: "تأییدکننده",
  signer: "امضاکننده",
  witness: "شاهد",
};

export const SIGNATURE_ROLE_TONES: Record<SignatureRole, CorrespondenceTone> = {
  author: "fog",
  reviewer: "sky",
  approver: "amber",
  signer: "iris",
  witness: "fog",
};

export const SIGNATURE_STATUS_LABELS: Record<SignatureStatus, string> = {
  pending: "در انتظار امضا",
  signed: "امضاشده",
  rejected: "ردشده",
};

export const SIGNATURE_STATUS_TONES: Record<SignatureStatus, CorrespondenceTone> = {
  pending: "amber",
  signed: "emerald",
  rejected: "rose",
};

export const TEMPLATE_VARIABLE_TYPE_LABELS: Record<TemplateVariableType, string> = {
  text: "متنی",
  number: "عددی",
  date: "تاریخ",
  boolean: "بله/خیر",
  entity: "موجودیت",
};

export const RULE_TRIGGER_LABELS: Record<RuleTrigger, string> = {
  on_create: "هنگام ایجاد",
  on_register: "هنگام ثبت",
  on_receive: "هنگام دریافت",
  on_refer: "هنگام ارجاع",
  on_status_change: "هنگام تغییر وضعیت",
  on_event: "هنگام رویداد",
  scheduled: "زمان‌بندی‌شده",
};

export const RULE_CONDITION_FIELD_LABELS: Record<RuleConditionField, string> = {
  event: "رویداد",
  direction: "جهت",
  type: "نوع",
  priority: "اولویت",
  confidentiality: "محرمانگی",
  subject: "موضوع",
  content: "متن",
  summary: "خلاصه",
  keyword: "کلیدواژه",
  senderName: "نام فرستنده",
  senderUnitId: "واحد فرستنده",
  organizationId: "سازمان",
  relatedEntityType: "نوع موجودیت مرتبط",
  relatedEntityId: "شناسه موجودیت مرتبط",
  amount: "مبلغ",
  attachmentCount: "تعداد پیوست",
};

export const RULE_CONDITION_OPERATOR_LABELS: Record<RuleConditionOperator, string> = {
  equals: "برابر است با",
  not_equals: "برابر نیست با",
  contains: "شامل است",
  starts_with: "شروع می‌شود با",
  ends_with: "پایان می‌یابد با",
  in: "در مجموعه",
  gt: "بزرگ‌تر از",
  lt: "کوچک‌تر از",
  exists: "وجود دارد",
  regex: "تطابق با الگو",
};

export const RULE_ACTION_TYPE_LABELS: Record<RuleActionType, string> = {
  assign_unit: "اختصاص واحد",
  assign_user: "اختصاص کاربر",
  set_priority: "تنظیم اولویت",
  set_category: "تنظیم دسته",
  add_tag: "افزودن برچسب",
  link_entity: "پیوند موجودیت",
  notify: "اطلاع‌رسانی",
  request_approval: "درخواست تأیید",
  request_signature: "درخواست امضا",
  auto_reply: "پاسخ خودکار",
  archive: "بایگانی",
};

export const LINK_ENTITY_TYPE_LABELS: Record<LinkEntityType, string> = {
  purchasingRequest: "درخواست خرید",
  tender: "مناقصه",
  tenderOffer: "پیشنهاد مناقصه",
  purchaseOrderItem: "قلم سفارش خرید",
  budgetLine: "ردیف بودجه",
  budgetAllocation: "تخصیص بودجه",
  budgetEncumbrance: "تعهد بودجه",
  paymentOrder: "دستور پرداخت",
  goodsReceipt: "رسید کالا",
  inventory: "موجودی",
  stockMovement: "گردش کالا",
  consumption: "مصرف",
  store: "فروشگاه",
  wareModel: "مدل کالا",
  ware: "کالا",
  account: "حساب",
  journalEntry: "سند حسابداری",
  journalEntryLine: "ردیف سند حسابداری",
  costCenter: "مرکز هزینه",
  fiscalYear: "سال مالی",
  unit: "واحد",
  user: "کاربر",
  organization: "سازمان",
  other: "سایر",
};

export const LINK_RELATION_LABELS: Record<LinkRelation, string> = {
  reference: "مرجع",
  created_from: "ایجادشده از",
  related_to: "مرتبط با",
  approval_request: "درخواست تأیید",
  payment_request: "درخواست پرداخت",
  procurement_request: "درخواست خرید",
  budget_request: "درخواست بودجه",
  inventory_check: "بررسی موجودی",
  accounting_reference: "مرجع حسابداری",
};

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  in_app: "درون‌برنامه‌ای",
  email: "ایمیل",
  sms: "پیامک",
};

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatus, string> = {
  pending: "در انتظار",
  sent: "ارسال‌شده",
  read: "خوانده‌شده",
  failed: "ناموفق",
};

export const NOTIFICATION_STATUS_TONES: Record<NotificationStatus, CorrespondenceTone> = {
  pending: "amber",
  sent: "sky",
  read: "emerald",
  failed: "rose",
};

export function toneClass(tone: CorrespondenceTone | undefined): string {
  return TONE_CLASSES[tone ?? "fog"];
}

export function labelOf<T extends string>(
  map: Record<T, string>,
  value: T | string | undefined,
  fallback = "—",
): string {
  if (!value) return fallback;
  return (map as Record<string, string>)[value] ?? value;
}

export function toneOf<T extends string>(
  map: Record<T, CorrespondenceTone>,
  value: T | string | undefined,
): CorrespondenceTone {
  if (!value) return "fog";
  return (map as Record<string, CorrespondenceTone>)[value] ?? "fog";
}
