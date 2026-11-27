/**
 * Persian text for the messages the Lesan backend raises.
 *
 * The backend (`back/src/**`) throws English sentences — `throwError("Your
 * password is incorrect!")` — and they reach the UI verbatim through
 * `result.body.message`. The keys are lower-cased and stripped of trailing
 * punctuation before lookup, so both `You cant do this` and `You cant do this.`
 * resolve.
 *
 * Anything unmapped falls through unchanged: showing the raw message beats
 * hiding it, and a missing entry is easy to spot in the UI.
 */
const BACKEND_MESSAGES: Record<string, string> = {
  // ── authorization ────────────────────────────────────────────────
  "you cant do this": "شما مجاز به انجام این عملیات نیستید.",
  "active role not found": "نقش فعال یافت نشد. لطفاً نقش خود را دوباره انتخاب کنید.",
  "activeroleid is required": "نقش فعال مشخص نشده است. لطفاً نقش خود را دوباره انتخاب کنید.",

  // ── authentication ───────────────────────────────────────────────
  "this user does not exist at all": "کاربری با این مشخصات یافت نشد.",
  "your password is incorrect": "رمز عبور نادرست است.",
  "your account has been disabled please contact support":
    "حساب کاربری شما غیرفعال شده است. با پشتیبانی تماس بگیرید.",
  "user not exist": "کاربر یافت نشد.",

  // ── purchasing request ───────────────────────────────────────────
  "only draft purchasing requests can be submitted":
    "تنها درخواست‌های پیش‌نویس قابل ارسال هستند.",
  "purchasing request has no ware model": "برای این درخواست، مدل کالا انتخاب نشده است.",
  "purchasing request not found": "درخواست خرید یافت نشد.",
  "unit not found": "واحد یافت نشد.",
  "ware model not found": "مدل کالا یافت نشد.",
  "your active role does not have an associated unit":
    "نقش فعال شما به واحدی متصل نیست.",
  "requestingunitid is required": "واحد درخواست‌کننده مشخص نشده است.",
  "only requests in pendingfinalization status can be finalized":
    "تنها درخواست‌های در انتظار نهایی‌سازی قابل تأیید نهایی هستند.",

  // ── tender / offers ──────────────────────────────────────────────
  "tender offer not found": "پیشنهاد مناقصه یافت نشد.",
  "linked tender not found": "مناقصه مرتبط یافت نشد.",
  "only submitted offers can be selected": "تنها پیشنهادهای ارسال‌شده قابل انتخاب هستند.",
  "this tender offer does not belong to this purchasing request":
    "این پیشنهاد به درخواست خرید جاری تعلق ندارد.",
  "can only select a tender offer for a draft, pending, or inprogress request":
    "انتخاب پیشنهاد تنها برای درخواست پیش‌نویس، در انتظار یا در جریان ممکن است.",
  "can only create tender for a draft or active purchasing request":
    "ایجاد مناقصه تنها برای درخواست پیش‌نویس یا فعال ممکن است.",
  "this purchasing request already has an active tender close or cancel it before creating a new one":
    "این درخواست مناقصه فعال دارد. ابتدا آن را ببندید یا لغو کنید.",

  // ── budget / accounting ──────────────────────────────────────────
  "budget line not found": "ردیف بودجه یافت نشد.",
  "accounting period not found": "دوره مالی یافت نشد.",
  "accounting periods cannot overlap": "دوره‌های مالی نباید هم‌پوشانی داشته باشند.",
  "period start date must precede end date": "تاریخ شروع باید پیش از تاریخ پایان باشد.",
  "only open accounting periods can be edited": "تنها دوره‌های مالی باز قابل ویرایش هستند.",
  "resolve draft journal entries before closing the period":
    "پیش از بستن دوره، اسناد حسابداری پیش‌نویس را تعیین تکلیف کنید.",

  // ── correspondence ───────────────────────────────────────────────
  "correspondence number already exists for this organization":
    "شماره مکاتبه در این سازمان تکراری است.",
  "correspondence is not editable in its current state":
    "مکاتبه در وضعیت فعلی قابل ویرایش نیست.",
  "correspondence is read-only in its current state":
    "مکاتبه در وضعیت فعلی فقط خواندنی است.",
  "only draft correspondence can be removed": "تنها مکاتبات پیش‌نویس قابل حذف هستند.",
  "only outgoing correspondence can be sent": "تنها مکاتبات صادره قابل ارسال هستند.",
  "only incoming correspondence can be received": "تنها مکاتبات وارده قابل دریافت هستند.",
  "cancellation reason is required": "دلیل لغو الزامی است.",
  "correspondence number must not be empty": "شماره مکاتبه نباید خالی باشد.",
  "correspondence must be registered before routing":
    "پیش از ارجاع، مکاتبه باید ثبت شود.",
  "at least one routing target is required": "حداقل یک مقصد ارجاع لازم است.",
  "routing is not open for a decision": "این ارجاع در وضعیت تصمیم‌گیری نیست.",
  "routing is not open for completion": "این ارجاع در وضعیت تکمیل نیست.",
  "unsupported bulk action": "این عملیات گروهی پشتیبانی نمی‌شود.",
  "a category cannot be its own parent": "یک دسته نمی‌تواند والد خودش باشد.",
  "no assignment target provided": "مقصدی برای ارجاع انتخاب نشده است.",

  // ── store / inventory ────────────────────────────────────────────
  "storehead role must have a store scope": "نقش رئیس فروشگاه به فروشگاهی متصل نیست.",
  "you can only update stuff status for prs assigned to your store":
    "تنها وضعیت اقلام درخواست‌های فروشگاه خودتان قابل تغییر است.",
  "warehouse unit not found": "واحد انبار یافت نشد.",
  "ware not found": "کالا یافت نشد.",
  "unitid is required and cannot be derived from active role":
    "واحد مشخص نشده و از نقش فعال قابل استخراج نیست.",

  // ── organisation ─────────────────────────────────────────────────
  "orgid is required for manager/admin role":
    "برای نقش مدیر، شناسه سازمان الزامی است.",
  "role must have an organization scope or orgid must be provided":
    "نقش باید محدوده سازمانی داشته باشد یا شناسه سازمان ارائه شود.",
  "orghead role must have an organization scope":
    "نقش رئیس سازمان به سازمانی متصل نیست.",
  "unithead role must have a unit scope": "نقش رئیس واحد به واحدی متصل نیست.",
  "unit id is required": "شناسه واحد الزامی است.",
}

/** Lower-case, collapse whitespace and drop trailing punctuation. */
function normaliseKey(message: string): string {
  return message
    .trim()
    .toLowerCase()
    .replace(/[\s]+/g, " ")
    .replace(/[.!?؛،]+$/g, "")
}

export function resolveActionErrorMessage(
  message: string | undefined,
  fallback: string,
): string {
  const raw = (message || "").trim()
  if (!raw) return fallback

  const mapped = BACKEND_MESSAGES[normaliseKey(raw)]
  if (mapped) return mapped

  // Lesan validation errors are English structs ("At path: set.x -- Expected…").
  // They describe an internal contract, so they are never useful to a user.
  if (/^at path:/i.test(raw)) {
    return "اطلاعات ارسالی معتبر نیست. لطفاً مقادیر را بازبینی کنید."
  }

  return raw
}
