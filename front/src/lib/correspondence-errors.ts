const FALLBACK = "خطا در انجام عملیات";

const ERROR_MESSAGES: { fragment: string; message: string }[] = [
  {
    fragment: "illegal correspondence transition",
    message: "وضعیت مکاتبه تغییر کرده است. صفحه را دوباره بارگذاری کنید.",
  },
  {
    fragment: "cannot reply to archived or cancelled correspondence",
    message: "پاسخ به مکاتبه بایگانی‌شده یا لغوشده امکان‌پذیر نیست.",
  },
  {
    fragment: "correspondence number already exists",
    message: "شماره مکاتبه در این سازمان تکراری است.",
  },
  {
    fragment: "correspondence number must not be empty",
    message: "شماره مکاتبه نمی‌تواند خالی باشد.",
  },
  {
    fragment: "cannot complete correspondence while blocking routings",
    message: "تا زمانی که ارجاع‌های مسدودکننده باز هستند، مکاتبه تکمیل نمی‌شود.",
  },
  {
    fragment: "only incoming correspondence can be received",
    message: "تنها مکاتبات ورودی قابل دریافت هستند.",
  },
  {
    fragment: "only outgoing correspondence can be sent",
    message: "تنها مکاتبات خروجی قابل ارسال هستند.",
  },
  {
    fragment: "a correspondence id or thread key is required",
    message: "شناسه مکاتبه یا کلید رشته لازم است.",
  },
  {
    fragment: "at least one routing target is required",
    message: "حداقل یک مقصد ارجاع لازم است.",
  },
  {
    fragment: "cancellation reason is required",
    message: "دلیل لغو الزامی است.",
  },
  {
    fragment: "reason is required",
    message: "دلیل لغو الزامی است.",
  },
  {
    fragment: "user not exist",
    message: "نشست شما منقضی شده است. لطفاً دوباره وارد شوید.",
  },
  {
    fragment: "active role not found",
    message: "نقش فعال یافت نشد. لطفاً نقش خود را دوباره انتخاب کنید.",
  },
  {
    fragment: "remote ai",
    message: "سرویس هوش مصنوعی در دسترس نیست.",
  },
  {
    fragment: "timeout",
    message: "سرویس هوش مصنوعی در دسترس نیست.",
  },
  {
    fragment: "forbidden",
    message: "شما به این مکاتبه دسترسی ندارید.",
  },
  {
    fragment: "you cant do this",
    message: "شما مجاز به انجام این عملیات نیستید.",
  },
];

export function mapCorrespondenceError(message?: string): string {
  const raw = (message || "").trim();
  if (!raw) return FALLBACK;
  const lower = raw.toLowerCase();
  const match = ERROR_MESSAGES.find((entry) => lower.includes(entry.fragment));
  return match?.message ?? raw;
}

export function correspondenceErrorToast(message?: string): string {
  return mapCorrespondenceError(message) || FALLBACK;
}

export { FALLBACK as CORRESPONDENCE_ERROR_FALLBACK };
