# راهنمای جامع تست — لسان‌ساتک

**مجموعه تست:** `back/http/e2e.json` — **۸۷۰ ورودی**، **۳۲۸ از ۳۲۸ اکشن بک‌اند پوشش داده شده (۱۰۰٪)**.
**نتیجه اجرای کامل روی پایگاه داده تازه:** **۷۸۸ موفق · ۸۲ شکست مورد انتظار · ۰ مشکل.**

این راهنما کل داده‌های اولیه و همه حساب‌های کاربری را مستند می‌کند: نام، ایمیل، شماره
همراه، رمز عبور، نقش‌ها، دامنه نقش‌ها و پرچم‌های قابلیتی. همچنین شنیای (sandbox) تولیدی
پوشش کامل را توضیح می‌دهد که بقیهٔ پایانه‌ها — از جمله کل دامنهٔ مکاتبات و همهٔ
پایانه‌های `remove` — را واقعاً پوشش می‌دهد.

| مورد | مقدار |
|---|---|
| زمان اجرا | Deno + Lesan `jsr:@hemedani/lesan@^0.2.3` (معادل **۰٫۲٫۴**) |
| پورت بک‌اند | **۱۳۷۰** (پیش‌فرض `APP_PORT` در `back/mod.ts`) |
| آدرس API | `POST http://localhost:1370/lesan` |
| پلی‌گراند | `http://localhost:1370/playground` |
| فرانت‌اند | `http://localhost:3000` (`pnpm dev`) |
| نام سرویس | `main` برای همهٔ اکشن‌ها |
| سرصفحهٔ احراز هویت | `token: <JWT>` — **بدون** پیشوند `Bearer` |
| فیلد اجباری بدنه | `details.set.activeRoleId` (به‌جز `user.login`، `user.tempUser`، `user.registerUser`، `user.getMe`) |
| رمز پیش‌فرض همهٔ حساب‌ها | `password123` |
| مدل / اکشن ثبت‌شده | ۴۳ مدل / ۳۲۸ اکشن |

> **توضیح پورت:** در `back/AGENTS.md` هنوز پورت `1405` آمده است، اما پیش‌فرض کد در
> `back/mod.ts` مقدار `1370` است و همان چیزی است که `.env.local` فرانت‌اند و این راهنما
> استفاده می‌کنند. فایل `.env.backend` مقدار `APP_PORT=1405` را ست می‌کند؛ اگر با آن فایل
> اجرا شود، سرویس روی ۱۴۰5 بالا می‌آید.

---

## فهرست مطالب

۱. [اجرای مجموعه تست](#۱-اجرای-مجموعه-تست)
۲. [قرارداد `expectedFailure` در لسان](#۲-قرارداد-expectedfailure-در-لسان)
۳. [راهنمای کامل حساب‌های کاربری](#۳-راهنمای-کامل-حسابهای-کاربری)
۴. [نقش‌ها، دامنه‌ها و قابلیت‌ها](#۴-نقشها-دامنهها-و-قابلیتها)
۵. [نقشهٔ داده‌های اولیه](#۵-نقشهٔ-دادههای-اولیه)
۶. [ماتریس پوشش کامل API](#۶-ماتریس-پوشش-کامل-api)
۷. [چرخهٔ خرید مستقیم](#۷-چرخهٔ-خرید-مستقیم)
۸. [چرخهٔ مزایده](#۸-چرخهٔ-مزایده)
۹. [رد، محافظ بایگانی و بستن دوره](#۹-رد-محافظ-بایگانی-و-بستن-دوره)
۱۰. [انبار، انتقال و مصرف](#۱۰-انبار-انتقال-و-مصرف)
۱۱. [چرخهٔ مکاتبات](#۱۱-چرخهٔ-مکاتبات)
۱۲. [جداسازی بین‌سازمانی](#۱۲-جداسازی-بینسازمانی)
۱۳. [فهرست تست‌های منفی](#۱۳-فهرست-تستهای-منفی)
۱۴. [چک‌لیست راستی‌آزمایی](#۱۴-چکلیست-راستیآزمایی)
۱۵. [پیوست الف — کلیدهای ثبت‌شده](#پیوست-الف--کلیدهای-ثبتشده)
۱۶. [پیوست ب — یافته‌های بک‌اند](#پیوست-ب--یافتههای-بکاند)

---

## ۱. اجرای مجموعه تست

### ۱.۱ در پلی‌گراند (مسیر رسمی)

```bash
cd /Users/syd/work/sitak/lesanSatek/back
MONGO_DB=lesanSatek_e2e APP_PORT=1370 ENV=development deno run --allow-all mod.ts
```

نشانهٔ `http://localhost:1370/playground` را باز کنید، به زبانهٔ **E2E** بروید،
فایل `back/http/e2e.json` را درون‌ریزی (Import) کنید و **Run** را بزنید. این مجموعه
حالت‌مند و مرتب است؛ باید سرِ تا ته، روی یک پایگاه دادهٔ **خالی** اجرا شود.

ورودی اول (`user.tempUser`) فقط وقتی موفق است که مجموعهٔ `user` خالی باشد؛ پس برای اجرای
مجدد به یک `MONGO_DB` تازه نیاز دارید.

### ۱.۲ با اجراکنندهٔ محلی

`ignore-scripts/_run_e2e.py` دقیقاً همان رفتار اجراکنندهٔ پلی‌گراند را بازسازی می‌کند،
از جمله تطبیق `expectedFailure`:

```bash
python3 ignore-scripts/_run_e2e.py \
  --file back/http/e2e.json \
  --base-url http://127.0.0.1:1370 \
  --continue
```

خروجی مورد انتظار: `788 passed, 82 expected failures, 0 problems`.

### ۱.۳ تولید دوبارهٔ `e2e.json`

فایل `back/http/e2e.json` **تولیدشدنی** است و مبدأ حقیقت آن
`ignore-scripts/_build_e2e.py` است:

```bash
python3 ignore-scripts/_build_e2e.py     # بازنویسی back/http/e2e.json
```

هرگز `e2e.json` را دستی ویرایش نکنید؛ ورودی‌ها را در تولیدکننده اضافه یا اصلاح کنید.

### ۱.۴ سایر مجموعه‌ها در `back/http/`

| فایل | ورودی | کاربرد |
|---|---|---|
| `e2e.json` | ۸۷۰ | مجموعهٔ کامل‌پوشش که در این سند توضیح داده شده |
| `e2e-with-remove.json` | ۲۶۱ | مجموعهٔ قدیمی تک‌سازمانی، فقط برای مرجع |
| `accounting-e2e.json` | ۳۲ | کاوشگر اختصاصی حسابداری |
| `Configdata.json` | ۵۱ | نمونه‌های پیکربندی |
| `_tests__/*.json` | ۷۰ | نمونه‌های دستی هر دامنه (فقط سند/فیکسچر) |

---

## ۲. قرارداد `expectedFailure` در لسان

لسان **۰٫۲٫۴** (نسخه‌ای که این مخزن به آن می‌رسد) در اجراکنندهٔ E2E پلی‌گراند از شکستِ
مورد انتظار پشتیبانی می‌کند. هر ورودی می‌تواند این فیلد را داشته باشد:

```jsonc
{
  "id": "cov-neg-ordinary-add-org",
  "bodyHeaders": "{ ... }",
  "repeat": 1,
  "captures": [],
  "expectedFailure": { "message": "You cant do this" }
}
```

تعریف `E2eForm` (از `jsr:@hemedani/lesan@0.2.4/src/server/playground/comp/context/actionType.ts`):

```ts
export interface E2eForm {
  id: string;
  bodyHeaders: string;
  repeat: number;
  captures: { key: string; value: string }[];
  expectedFailure?: { message: string };
}
```

منطق تطبیق (`isExpectedFailureMet` در `.../comp/E2E.tsx`) دقیقاً چنین است:

```ts
if (!expectedFailure) return false;              // این ورودی شکست‌محور نیست
if (response?.success !== false) return false;   // باید واقعاً شکست بخورد
const expectedMessage = expectedFailure.message?.trim();
if (!expectedMessage) return true;               // پیام خالی => هر شکستی قبول است
const actualMessage = response?.body?.message;   // فقط رشته
return !!actualMessage && actualMessage.includes(expectedMessage);
```

نکاتی که هنگام نوشتن ورودی مهم‌اند:

- درخواست **باید** با `success: false` برگردد. موفق شدنِ این ورودی‌ها به‌عنوان شکست واقعی
  گزارش می‌شود.
- تطبیق پیام از نوع **زیررشته** (`includes`) است، نه برابری.
- `"message": ""` یعنی «این ورودی باید شکست بخورد، به هر دلیلی». مجموعه برای خطاهای
  لایهٔ اعتبارسنجی (که متنشان را superstruct تولید می‌کند) از همین استفاده می‌کند.
- ورودی‌های شکست‌محور **هیچ capture‌ای ندارند**، چون بدنهٔ خطا `_id` ندارد.
- در پلی‌گراند این موارد در پنل جداگانهٔ **Expected Failures** نمایش داده می‌شوند و به
  فهرست قرمز **Fails** اضافه نمی‌شوند.

### ۲.۱ نحو capture و متغیرها

- `bodyHeaders` یک **رشتهٔ JSON** است که `headers` و `body` را دارد.
- هر `{variableName}` داخل مقادیر رشته‌ای با مقدار capture‌شدهٔ قبلی جایگزین می‌شود.
- `captures[].value` یک مسیر کروشه‌ای است؛ مثلاً `[body][_id]`، `[body][0][_id]`،
  `[body][user][roles][1][roleId]`. قطعه‌های عددی به آرایه اشاره می‌کنند.
- capture از **آخرین** پاسخ حلقهٔ `repeat` آن ورودی گرفته می‌شود.
- `{faker.xxx.yyy(arg)}` دادهٔ جعلی تولید می‌کند (در این مجموعه استفاده نشده).
- **داخل متن بارگذاری `{...}` نگذارید.** اجراکننده آن را ارجاع متغیر می‌شمارد. به همین
  دلیل قالب‌های مکاتبات در این مجموعه متن ساده ذخیره می‌کنند تا `{{placeholder}}` —
  توضیح کامل در پیوست ب.

---

## ۳. راهنمای کامل حساب‌های کاربری

**رمز همهٔ حساب‌های زیر `password123` است** و رمز دیگری در مجموعه وجود ندارد. همهٔ این
حساب‌ها را خودِ `e2e.json` می‌سازد؛ چیزی از پیش وجود ندارد.

### ۳.۱ حساب راه‌انداز (سراسری)

| # | نام | ایمیل | همراه | جنسیت | سازنده | نقش‌ها | توضیح |
|---|---|---|---|---|---|---|---|
| ۱ | سید امیر حسینی | `admin@lesansatek.com` | `09120000000` | Male | `user.tempUser` | `Ordinary` (خودکار) + `Manager` (با `gen-add-manager-role`) | `isGhost: true`. فقط وقتی مجموعهٔ کاربران خالی است ساخته می‌شود. |

این کاربر ghost تنها حسابی است که از کنترل نقش، قابلیت و دامنه عبور می‌کند، و آن هم **تنها
تا زمانی** که نقش فعالش دامنه نداشته باشد. مجموعه برای کارهای مدیریتی نقش `Manager` بدون
دامنه (`{managerRoleId}`) را انتخاب می‌کند.

### ۳.۲ مدیران فروشگاه (حساب سراسری، نقش دامنه‌دار روی فروشگاه)

| # | نام | ایمیل | همراه | جنسیت | نقش | دامنه | شناسهٔ ورودی‌ها |
|---|---|---|---|---|---|---|---|
| ۲ | سارا کریمی | `store.a@lesansatek.com` | `09122000001` | Female | `StoreHead` | `store: storeaId` (فروشگاه آلفا) | `gen-store-a-head-user`، `gen-store-a-head-role`، `gen-store-a-head-login` |
| ۳ | بهنام رستمی | `store.b@lesansatek.com` | `09122000002` | Male | `StoreHead` | `store: storebId` (فروشگاه بتا) | `gen-store-b-head-user`، `gen-store-b-head-role`، `gen-store-b-head-login` |

مدیران فروشگاه **هیچ پرچم قابلیتی ندارند** — خودِ نقش `StoreHead` به‌همراه دامنهٔ فروشگاه
کل مجوز است. پنل `/storehead` مال این حساب‌هاست: مدیریت کالا (stuff)، پیشنهادهای مزایده و
وضعیت ارسال.

### ۳.۳ سازمان آلفا

هر هفت حساب با `user.addUser` درون `{aOrgId}` ساخته می‌شوند، سپس با
`user.addOrRemoveRoles` نقش دامنه‌دار می‌گیرند و最后登录 می‌کنند.

| # | نام | ایمیل | همراه | جنسیت | نقش | دامنه | پنل |
|---|---|---|---|---|---|---|---|
| ۴ | رضا آلفایی | `orghead.a@lesansatek.com` | `09121000001` | Male | `OrgHead` | `organization: aOrgId` | `/orghead` |
| ۵ | علی آزمایشگاهی | `lab.a@lesansatek.com` | `09121000002` | Male | `Employee` | `unit: aLabUnitId` | `/requests` |
| ۶ | محمد انباری | `wh.a@lesansatek.com` | `09121000003` | Male | `UnitHead` | `unit: aWhUnitId` | `/unit-head` |
| ۷ | حسن سردخانه | `cold.a@lesansatek.com` | `09121000004` | Male | `UnitHead` | `unit: aColdUnitId` | `/unit-head` |
| ۸ | فاطمه مالی | `fin.a@lesansatek.com` | `09121000005` | Female | `UnitHead` | `unit: aFinUnitId` | `/unit-head` |
| ۹ | پریسا تدارکات | `proc.a@lesansatek.com` | `09121000006` | Female | `UnitHead` | `unit: aProcUnitId` | `/unit-head` |
| ۱۰ | کیان کیفیت | `qa.a@lesansatek.com` | `09121000007` | Male | `UnitHead` | `unit: aQaUnitId` | `/unit-head` |

### ۳.۴ سازمان بتا

قرینهٔ کامل آلفا با افراد متفاوت و ایمیل‌های `.b`.

| # | نام | ایمیل | همراه | جنسیت | نقش | دامنه |
|---|---|---|---|---|---|---|
| ۱۱ | نیما بتایی | `orghead.b@lesansatek.com` | `09121000011` | Male | `OrgHead` | `organization: bOrgId` |
| ۱۲ | مریم آزمایشگاهی | `lab.b@lesansatek.com` | `09121000012` | Female | `Employee` | `unit: bLabUnitId` |
| ۱۳ | سعید انباری | `wh.b@lesansatek.com` | `09121000013` | Male | `UnitHead` | `unit: bWhUnitId` |
| ۱۴ | لیلا سردخانه | `cold.b@lesansatek.com` | `09121000014` | Female | `UnitHead` | `unit: bColdUnitId` |
| ۱۵ | امیر مالی | `fin.b@lesansatek.com` | `09121000015` | Male | `UnitHead` | `unit: bFinUnitId` |
| ۱۶ | نازنین تدارکات | `proc.b@lesansatek.com` | `09121000016` | Female | `UnitHead` | `unit: bProcUnitId` |
| ۱۷ | بهرام کیفیت | `qa.b@lesansatek.com` | `09121000017` | Male | `UnitHead` | `unit: bQaUnitId` |

### ۳.۵ شنیای پوشش — سازمان پوشش آزمون

با پیشوند `cov-` ساخته می‌شود تا پایانه‌هایی را که جریان‌های کسب‌وکار آلفا/بتا هرگز صداشان
نمی‌زنند اجرا کند. این شنیای **در انتهای مجموعه کاملاً حذف می‌شود**، پس وضعیت نهایی
دیتابیس فقط آلفا و بتا است.

| # | نام | ایمیل | همراه | جنسیت | نقش | دامنه | دلیل وجود |
|---|---|---|---|---|---|---|---|
| ۱۸ | سمیرا پوششی | `covhead@lesansatek.com` | `09123000001` | Female | `OrgHead` | `organization: covOrgId` | اجرای کل چرخهٔ مکاتبات و خرید شنیای داخل تننت خودش |
| ۱۹ | کاوه پوششی | `covemp@lesansatek.com` | `09123000002` | Male | `Employee` | `unit: covWhUnitId` | مقصد ارجاع‌ها و منبع تست‌های منفی کنترل نقش |
| ۲۰ | نگار پوششی | `covord@lesansatek.com` | `09123000003` | Female | `Ordinary` (خودکار، بدون دامنه) | — | اثبات فقط‌خواندنی بودن Ordinary: `organization.add`، `unit.add` و `file.remove` همگی رد می‌شوند |
| ۲۱ | پیمان پوشش | `covself@lesansatek.com` | `09123000009` | Male | بدون نقش | — | با `user.registerUser` عمومی ساخته و با `user.removeUser` حذف می‌شود |
| ۲۲ | حذف شدنی | `deleteme@lesansatek.com` | `09123999999` | Male | بدون نقش | — | هدف خالص `user.removeUser` در زنجیرهٔ حذف |

`covhead` و `covemp` تنها حساب‌هایی هستند — به‌جز ghost — که ده پرچم مکاتبات را دارند.
`covemp` عمداً این پرچم‌ها را دارد تا `correspondenceSignature.reject` و
`correspondenceRouting.decide` **به‌عنوان شرکت‌کنندهٔ ارجاع‌شده** اجرا شوند، نه مدیر.

### ۳.۶ پرچم‌های قابلیتی به تفکیک حساب

| حساب | قابلیت‌ها |
|---|---|
| `admin@lesansatek.com` | ندارد (Manager از کنترل قابلیت عبور می‌کند) |
| `store.a` / `store.b` | ندارد |
| `orghead.a` / `orghead.b` / `covhead` | `canManageBudget`، `canViewBudgetReports`، `canIssuePaymentOrder`، `canManageAccounting`، `canViewAccounting`، `canCloseAccountingPeriod`، `canPostManualJournalEntry`، `canCreateTender`، `canAssignItemsToOrder`، `canRegisterPurchaseRequest`، `canSubmitPurchaseRequest`، `canCreateConsumptionRecord`، `canConfirmGoodsReceipt`، `canViewHistory`، `canManageCorrespondence`، `canReadCorrespondence`، `canReferCorrespondence`، `canApproveCorrespondence`، `canArchiveCorrespondence`، `canDispatchCorrespondence`، `canManageCorrespondenceTemplates`، `canManageCorrespondenceRules`، `canViewCorrespondenceReports`، `canUseCorrespondenceAI` |
| `lab.a` / `lab.b` | `canRegisterPurchaseRequest`، `canSubmitPurchaseRequest`، `canAssignItemsToOrder`، `canCreateTender`، `canRespondToTender`، `canCreateConsumptionRecord`، `canViewWarehouse`، `canViewHistory`، `canConfirmGoodsReceipt` |
| `qa.a` / `qa.b` | `canRegisterPurchaseRequest`، `canSubmitPurchaseRequest`، `canAssignItemsToOrder`، `canCreateConsumptionRecord`، `canViewWarehouse`، `canViewHistory` |
| `wh.a` / `wh.b` / `cold.a` / `cold.b` | `canViewWarehouse`، `canManageUnitInventory`، `canConfirmGoodsReceipt`، `canViewHistory` |
| `fin.a` / `fin.b` | `canManageBudget`، `canViewBudgetReports`، `canIssuePaymentOrder`، `canManageAccounting`، `canViewAccounting`، `canCloseAccountingPeriod`، `canPostManualJournalEntry`، `canViewHistory` |
| `proc.a` / `proc.b` | `canViewWarehouse`، `canCreateTender`، `canAssignItemsToOrder`، `canViewHistory` |
| `covemp` | فهرست `labEmp` **به‌همراه** هر ده قابلیت مکاتبات |
| `covord`، `deleteme` | ندارند؛ `covself` فقط `canRegisterPurchaseRequest` دارد |

---

## ۴. نقش‌ها، دامنه‌ها و قابلیت‌ها

نقش به‌صورت آرایه‌ای روی سند کاربر ذخیره می‌شود:

```ts
{ roleId: string /* UUID */, name: RoleName, scopeType?: "organization" | "unit" | "store", scopeId?: string }
```

| نقش | دسترسی | پنل | ارسال PR؟ |
|---|---|---|---|
| `Manager` | سراسری، عبور از دامنه و قابلیت | `/admin` | بله |
| `Admin` | سراسری، فقط Manager می‌تواند آن را بدهد | `/admin` | بله |
| `OrgHead` | یک سازمان (`scopeType: "organization"`) | `/orghead` | بله |
| `UnitHead` | یک واحد به‌همراه زیرمجموعه‌ها (`scopeType: "unit"`) | `/unit-head` | بله |
| `StoreHead` | یک فروشگاه (`scopeType: "store"`) | `/storehead` | خیر |
| `Employee` | مشروط به قابلیت و مشارکت در سند | `/requests` | فقط با `canSubmitPurchaseRequest` |
| `Ordinary` | فقط خواندن و اقدامات نویسنده/مقوم‌علی‌ه | `/ordinary` | خیر |

### ۴.۱ سه لایهٔ دسترسی

1. **دروازهٔ نقش — `grantAccess(checks)`.** کدام نقش‌ها مجاز به فراخوانی اکشن‌اند (به‌همراه
   قابلیت‌های اختیاری). فقط `activeRoleId` فراخواننده را می‌خواند و به شناسه‌های ارسالی
   کلاینت اعتماد نمی‌کند.
2. **دامنه استخراج‌شده از دیتابیس — `scopeResolvers`، `readScope`، `writeScope`.** دامنه از
   سند هدف در دیتابیس محاسبه می‌شود، نه از `scopeId` ارسالی کاربر.
3. **قواعد شیء‌محور — سرویس‌های مشترک.** `checkStoreHeadAccess`، `checkFinanceUnitAccess`،
   `checkWareModelAccess`، `consumptionScope`، `assignRoles`، `authzPolicy`.

### ۴.۲ قواعد عبور

- **Manager / Admin** از کنترل دامنه و قابلیت عبور می‌کنند، اما باید همچنان در یک
  `grantAccess` فهرست شده باشند.
- **Ghost** (`isGhost: true`) تنها تا زمانی از نقش/قابلیت/دامنه عبور می‌کند که نقش فعالش
  دامنه نداشته باشد. ghost با نقش دامنه‌دار دقیقاً مثل بقیه کنترل می‌شود.
- تنها راه مجاز بررسی این موضوع، هلپرهای `isGhostScopeBypass` و `isScopeBypass` در
  `utils/authzPolicy.ts` است.

### ۴.۳ ماتریس واگذاری نقش

| واگذارنده | می‌تواند بدهد | قید دامنه |
|---|---|---|
| Manager | همهٔ نقش‌ها | نامحدود |
| Admin | همه به‌جز Manager | نامحدود |
| OrgHead | OrgHead، UnitHead، Employee، Ordinary | داخل سازمان خودش |
| UnitHead | Employee، Ordinary | داخل واحد خودش |

ورودی‌های `cov-neg-head-assign-manager` و `cov-neg-head-remove-manager-role` اثبات می‌کنند
که OrgHead نمی‌تواند نقش `Manager` بسازد یا حذف کند.

---

## ۵. نقشهٔ داده‌های اولیه

### ۵.۱ کاتالوگ سراسری (مشترک بین دو سازمان)

| ورودی | می‌سازد | capture |
|---|---|---|
| `setup-tempuser` | کاربر ghost راه‌انداز | `ghostId`، `ghostEmail` |
| `gen-login` | ورود مدیر | `token`، `userId`، `roleId` |
| `gen-add-manager-role` | افزودن نقش `Manager` | `managerRoleId` |
| `gen-state` / `gen-city` | تهران | `stateId`، `cityId` |
| `gen-mfr-1` / `gen-mfr-2` | زیست شیمی، داروپخش | `mfr1Id`، `mfr2Id` |

سلسله‌مراتب کالا:

| کالا | WareType | WareClass | WareGroup | WareModel | قیمت پایه |
|---|---|---|---|---|---|
| TSH | تجهیزات آزمایشگاهی | هماتولوژی | کیت | کیت TSH | ۲٬۵۰۰٬۰۰۰ |
| بتادین | مواد ضدعفونی | محلول ضدعفونی | بتادین | بتادین ۱۰٪ | ۵۰۰٬۰۰۰ |
| گاز | پانسمان | گاز | استریل | گاز استریل | ۱۲۰٬۰۰۰ |

فروشگاه‌ها و کالاها:

| فروشگاه | مدیر فروشگاه | کالا | تعداد | قیمت |
|---|---|---|---|---|
| فروشگاه آلفا | سارا کریمی | TSH | ۱۰۰ | ۲٬۸۰۰٬۰۰۰ |
| فروشگاه آلفا | سارا کریمی | بتادین | ۲۰۰ | ۵۶۰٬۰۰۰ |
| فروشگاه آلفا | سارا کریمی | گاز | ۵۰۰ | ۱۳۰٬۰۰۰ |
| فروشگاه بتا | بهنام رستمی | TSH | ۱۰۰ | ۲٬۶۵۰٬۰۰۰ |

### ۵.۲ درخت واحدها (عیناً در آلفا و بتا)

```
مدیریت {org}            (General، ریشه)     → {p}HqUnitId
├── آزمایشگاه {org}     (Expert)            → {p}LabUnitId
│   └── تضمین کیفیت {org} (Expert)          → {p}QaUnitId
├── انبار مرکزی {org}   (Warehouse)         → {p}WhUnitId
│   └── انبار سرد {org} (Warehouse)         → {p}ColdUnitId
├── واحد مالی {org}     (Finance)           → {p}FinUnitId
└── واحد تدارکات {org}  (Logistics)         → {p}ProcUnitId
```

`headId` هر واحد همان فرد متناظر در بخش ۳.۳ / ۳.۴ است.

### ۵.۳ فرآیندها

| کلید | نام | دامنه | گام‌ها |
|---|---|---|---|
| `gen` | فرآیند عمومی — {org} | بدون دامنه (سراسری سازمان) | تأیید انبار → تأیید مالی → بررسی تدارکات |
| `lab` | فرآیند آزمایشگاه — {org} | واحد آزمایشگاه | تأیید انبار → تأیید انبار سرد → تأیید مالی → بررسی تدارکات |
| `bet` | فرآیند بتادین — {org} | WareModel بتادین | تأیید انبار → تأیید مالی |

هر سه با `process.activateProcess` فعال می‌شوند و `cov-duplicate-process` صحت
`process.duplicateProcess` را نیز می‌سنجد.

### ۵.۴ بودجه و حسابداری هر سازمان

| ورودی | موجودیت | مقدار |
|---|---|---|
| `{p}-fiscal-year` | سال مالی | ۱۴۰۵-۰۱-۰۱ تا ۱۴۰۵-۱۲-۳۰ (۲۰۲۶-۰۴-۰۱ → ۲۰۲۷-۰۳-۳۱)، باز |
| `{p}-budget-line-1..4` | خط بودجه | BUD-{P}-001 ‏TSH ۱۰۰M · 002 بتادین ۵۰M · 003 گاز ۲۰۰M · 004 مزایده ۱۰۰M |
| `{p}-budget-allocation-*` | تخصیص | معادل کل مبلغ هر خط |
| `{p}-seed-coa` | حساب‌ها | طرح حساب‌های پیش‌فرض |
| `{p}-account-get-*` | حساب‌ها | موجودی ۱۲۰۰، حساب‌های پرداختنی ۲۱۰۰، بهای تمام‌شده ۵۱۰۰، بانک ۱۰۲۰، هزینه عملیاتی ۵۳۰۰ |
| `{p}-account-transport` | حساب | ۵۴۰۰ هزینه حمل |
| `{p}-accounting-period` | دوره | `1405-04` که در انتها بسته می‌شود |
| `{p}-cost-center` | مرکز هزینه | مرکز هزینه تدارکات |

### ۵.۵ درخواست‌های خرید هر سازمان

| PR | درخواست‌کننده | WareModel | تعداد | قیمت واحد | فرآیند | وضعیت نهایی |
|---|---|---|---|---|---|---|
| `tsh` | labEmp | TSH | ۱۰ | ۲٬۸۰۰٬۰۰۰ | `lab` | Completed |
| `bet` | qaHead | بتادین | ۲۰ | ۵۶۰٬۰۰۰ | `bet` | Completed |
| `gauze` | qaHead | گاز | ۱۰۰ | ۱۳۰٬۰۰۰ | `gen` (بازگشت به فرآیند عمومی) | Completed |
| `tender` | labEmp | TSH | ۵ | ۲٬۶۰۰٬۰۰۰ (پیشنهاد برنده) | `lab` | Completed |
| `reject` | labEmp | گاز | ۱ | ۱۳۰٬۰۰۰ | `lab` | Rejected |
| `archive` | qaHead | گاز | ۲ | ۱۳۰٬۰۰۰ | `gen` | Pending (باز می‌ماند) |

### ۵.۶ شنیای پوشش (گاما)

همه با پیشوند `cov-` ساخته می‌شوند و پیش از پایان مجموعه حذف می‌گردند.

| حوزه | رکوردها |
|---|---|
| سازمان | سازمان پوشش آزمون / Coverage Sandbox Organization |
| واحدها | مدیریت پوشش (General)، انبار پوشش (Warehouse)، مالی پوشش (Finance) |
| کاتالوگ | سازنده، WareType/Class/Group/Model/Ware، فروشگاه و کالای پوشش |
| جغرافیا | البرز (استان)، کرج (شهر) |
| بودجه | سال مالی پوشش ۱۴۰۵، ‏BUD-COV-001، یک تخصیص، دو تعهد (یکی آزاد، یکی تبدیل) |
| حسابداری | طرح حساب‌ها، حساب سفارشی ۵۹۹۹، دوره `COV-1405-01` (بسته)، مرکز هزینه `CC-COV-01`، سند دستی |
| خرید | PR پیش‌نویس ← تخصیص کالا ← حذف ← مجدد ← ارسال ← تأییدیه گام ← مزایده ← پیشنهاد ← برنده |
| انبار | رکورد انبار، تنظیم قطعی، انتقال، مصرف، حرکت موجودی |
| اسناد | رسید `GR-COV-001`، حواله (draft → sent_to_finance) |
| مکاتبات | ۲ دسته، ۲ قالب، ۱ قاعده، ۴ نامه (خارجی، وارده، داخلی، لغو) بعلاوه یک نامه محرمانه، ارجاع‌ها، امضاها، پیوندها، اعلان‌ها |
| زنجیره حذف | نسخه خودبسنده از هر مدل قابل‌حذف، بدون `hardCascade` |

---

## ۶. ماتریس پوشش کامل API

هر ۳۲۸ اکشن ثبت‌شده در `e2e.json` اجرا می‌شود. **استاندارد** = مجموعه CRUD معمول لسان؛
**اختصاصی** = اکشن‌های دست‌نویس.

| مدل | اکشن | استاندارد | اختصاصی |
|---|---|---|---|
| account | ۷ | add, count, get, gets, remove, update | seedDefaultChartOfAccounts |
| accountingPeriod | ۷ | add, count, get, gets, remove, update | closePeriod |
| budgetAllocation | ۴ | add, get, gets, remove | — |
| budgetEncumbrance | ۵ | add, gets, remove | convertToSpend, release |
| budgetLine | ۱۰ | add, count, get, gets, remove, update, updateRelations | deductDirect, getBudgetReport, getYearEndReport |
| city | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| consumption | ۵ | add, count, get, gets, remove | — |
| correspondence | ۲۹ | add, count, get, gets, remove, update, updateRelations | archive, assign, bulkAction, cancel, classify, complete, createDraftPurchasingRequest, getInbox, getLinkedContext, getOutbox, getStats, getThread, getTimeline, linkEntity, markRead, receive, refer, reply, runAutomation, send, suggestRouting |
| correspondenceCategory | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| correspondenceLink | ۵ | add, count, get, gets, remove | — |
| correspondenceNotification | ۶ | count, get, gets | dispatch, markAllRead, markRead |
| correspondenceRouting | ۱۰ | add, count, get, gets, remove, update | complete, decide, getMyTasks, markRead |
| correspondenceRule | ۸ | add, count, get, gets, remove, update | activate, test |
| correspondenceSignature | ۶ | add, count, get, gets | reject, sign |
| correspondenceTemplate | ۱۰ | add, count, get, gets, remove, update, updateRelations | activate, duplicate, renderPreview |
| costCenter | ۶ | add, count, get, gets, remove, update | — |
| file | ۶ | get, gets, remove, update | getFiles, uploadFile |
| fiscalYear | ۷ | add, get, gets, remove, update, updateRelations | close |
| goodsReceipt | ۵ | add, get, gets, remove, update | — |
| inventory | ۱۰ | add, count, get, gets, remove, update, updateRelations | adjust, getWarehouseInventory, transfer |
| journalEntry | ۷ | count, get, gets | getGeneralLedger, getIncomeStatement, getTrialBalance, postManual |
| journalEntryLine | ۳ | count, get, gets | — |
| manufacturer | ۶ | add, count, get, gets, remove, update | — |
| organization | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| paymentOrder | ۶ | add, get, gets, remove, update | markPaid |
| process | ۹ | add, count, get, gets, remove, update, updateRelations | activateProcess, duplicateProcess |
| processStep | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| purchasingRequest | ۱۸ | add, count, get, gets, remove, update, updateRelations | addStuff, checkStoreAvailability, finalize, getHistory, getPendingByUnit, removeFromPurchase, removeTenderSelection, selectTenderOffer, submit, updateStuffStatus, warehouseCheck |
| state | ۶ | add, count, get, gets, remove, update | — |
| stepApproval | ۶ | add, count, get, gets, remove | submitDecision |
| stockMovement | ۴ | count, get, gets, remove | — |
| store | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| stuff | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| tag | ۶ | add, count, get, gets, remove, update | — |
| tender | ۹ | add, count, get, gets, remove, update, updateRelations | award, close |
| tenderOffer | ۵ | count, get, gets, remove | submit |
| unit | ۸ | add, count, get, gets, remove, update, updateRelations | getOrgChart |
| user | ۱۳ | — | addOrRemoveRoles, addUser, countUsers, dashboardStatistic, getMe, getUser, getUsers, login, registerUser, removeUser, tempUser, updateUser, updateUserRelations |
| ware | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| wareClass | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| wareGroup | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| wareModel | ۷ | add, count, get, gets, remove, update, updateRelations | — |
| wareType | ۶ | add, count, get, gets, remove, update | — |

**قواعد شکل پایانه‌ها** که مجموعه به آن‌ها تکیه دارد (بر اساس اعتبارسنج‌ها راستی‌آزمایی شده):

| شکل | مدل‌ها |
|---|---|
| `count` شیء `{ qty }` برمی‌گرداند → تصویر `{"qty": 1}` | organization, unit, process, processStep, state, city, manufacturer, wareType, wareClass, wareGroup, wareModel, ware, store, stuff, tag, budgetLine, inventory, stockMovement, tender, tenderOffer, stepApproval و `user.countUsers` |
| `count` شیء `{ count }` برمی‌گرداند → تصویر `{"count": 1}` | account, accountingPeriod, costCenter, journalEntry, journalEntryLine |
| بدون تصویر计数 | consumption (`{}`) و هر ۸ مدل مکاتبات (**`get` را کاملاً حذف کنید**) |
| `remove` با تصویر `{"success": 1}` | همهٔ مدل‌های دارای پایانه حذف |
| اکشن‌های گزارشی تصویرشان `object({})` است → `{}` بفرستید | budgetLine.getBudgetReport، budgetLine.getYearEndReport، journalEntry.getTrialBalance / getIncomeStatement / getGeneralLedger، unit.getOrgChart، purchasingRequest.getHistory، user.dashboardStatistic |
| اکشن‌هایی که **هیچ** `get` ندارند | ۸ count مکاتبات، correspondence.bulkAction / classify / getLinkedContext / getStats / runAutomation / suggestRouting، correspondenceRouting.getMyTasks، correspondenceTemplate.renderPreview |

---

## ۷. چرخهٔ خرید مستقیم

مراحل برای **آلفا**؛ همین ترتیب برای بتا هم اجرا می‌شود.

| گام | ورودی | بازیگر | نتیجه |
|---|---|---|---|
| ۱ | `{p}-pr-{tag}` | labEmp / qaHead | `purchasingRequest.add` ← `Draft`، بدون فرآیند |
| ۲ | `{p}-warehouse-check-{tag}` | درخواست‌کننده | `purchasingRequest.warehouseCheck` |
| ۳ | `{p}-addstuff-{tag}` | درخواست‌کننده | `addStuff` ← `selectionType: "stuff"`، `estimatedAmount = تعداد × قیمت` |
| ۴ | `{p}-submit-{tag}` | درخواست‌کننده | `submit` ← `Pending`، فرآیند خودکار حل می‌شود، `currentStep = 0`، تأییدیه‌های در انتظار ساخته می‌شوند |
| ۵ | تأییدها | رؤسای واحدها | `stepApproval.submitDecision` برای هر واحد؛ گام مالی **باید** `budgetLineId` بفرستد |
| ۶ | — | — | آخرین تأیید ← `PendingFinalization`، تاریخچه `all_steps_approved`، تعهد ثبت‌شده |
| ۷ | `{p}-finalize-{tag}` | OrgHead | `finalize` ← `Completed` و برنده ثبت می‌شود |
| ۸ | ارسال | StoreHead | `updateStuffStatus`: `assigned → ready_to_ship → shipped → delivered` |
| ۹ | رسید | whHead | `goodsReceipt.add` ← موجودی، حواله پیش‌نویس، تبدیل تعهد به خرج، سند بدهکار موجودی / بستانکار پرداختنی |
| ۱۰ | پرداخت | OrgHead | `paymentOrder.markPaid` ← `paid` و سند بدهکار پرداختنی / بستانکار بانک |

ترتیب تأیید درخواست TSH:

| گام | کاربر | واحد |
|---|---|---|
| ۱ | `wh.a@lesansatek.com` | انبار مرکزی آلفا |
| ۲ | `cold.a@lesansatek.com` | انبار سرد آلفا |
| ۳ | `fin.a@lesansatek.com` | واحد مالی آلفا (**با BUD-A-001**) |
| ۴ | `proc.a@lesansatek.com` | واحد تدارکات آلفا |

---

## ۸. چرخهٔ مزایده

برای هر سازمان:

۱. `labEmp` یک PR پیش‌نویس برای ۵ عدد TSH می‌سازد.
۲. `tender.add` روی PR، سپس `tender.updateRelations` هر دو فروشگاه را تخصیص می‌دهد (Manager).
۳. `tenderOffer.submit` — فروشگاه آلفا ۲٬۷۰۰٬۰۰۰ و فروشگاه بتا ۲٬۶۰۰٬۰۰۰ (با حساب StoreHead).
۴. فرآیند آزمایشگاه تأیید می‌شود (انبار ← سرد ← مالی با BUD-4 ← تدارکات).
۵. OrgHead با `selectTenderOffer` پیشنهاد B را برنده و سپس `finalize` می‌کند.

انتظار: مزایده `awarded`، پیشنهاد B `accepted`، پیشنهاد A `rejected`، PR `Completed` با
`estimatedAmount = ۱۳٬۰۰۰٬۰۰۰`، رسید `GR-{P}-TENDER` از فروشگاه بتا، پرداخت ۱۳٬۰۰۰٬۰۰۰ و
۵ عدد TSH به انبار.

کلیدها: `{p}TenderId`، `{p}TenderOfferAId`، `{p}TenderOfferBId`.

شنیا همین شکل را با یک فروشنده (`cov-tender*`) تکرار می‌کند و علاوه بر آن
`removeTenderSelection` را پس از انتخاب یک پیشنهاد می‌سنجد.

---

## ۹. رد، محافظ بایگانی و بستن دوره

| مورد | ورودی | انتظار |
|---|---|---|
| رد | `{p}-reject-decision` | رد سرپرست انبار با یادداشت «موجودی کافی نیست» ← PR به `Rejected` و تاریخچه `step_rejected` |
| محافظ بایگانی | `neg-{p}-archive-blocked` | بایگانی فرآیند با درخواست در جریان رد می‌شود: `Cannot archive process: N purchasing request(s) are still in progress…` |
| فعال‌سازی دوباره | `cov-neg-activate-twice` | `process.activateProcess` روی فرآیند فعال رد می‌شود |
| فعال‌سازی بدون گام | `cov-neg-activate-no-steps` | `process.activateProcess` روی فرآیند بدون گام رد می‌شود |
| بستن دوره | `{p}-period-close` | دوره `1405-04` بسته می‌شود |
| ثبت در دوره بسته | `neg-{p}-post-to-closed-period` | `Accounting period 1405-04 is closed` |
| بستن دوباره | `cov-neg-close-period-again` | فراخوانی دوم `closePeriod` رد می‌شود |
| سند نامتعادل | `cov-neg-unbalanced-entry` | `postManual` فقط‌بدهکار رد می‌شود |

---

## ۱۰. انبار، انتقال و مصرف

| کنش | اثر |
|---|---|
| `goodsReceipt.add` | `inventoryManager.addStock` ← حرکت موجودی با دلیل `goods_receipt` |
| `inventory.transfer` | `removeStock` + `addStock` ← دو حرکت `transfer_out` و `transfer_in` |
| `consumption.add` | `removeStock` ← حرکت `consumption` و سند بدهکار بهای تمام‌شده / بستانکار موجودی |
| `inventory.adjust` | مقدار **مطلق** را ست می‌کند و **هیچ** حرکت موجودی نمی‌نویسد (پیوست ب را ببینید) |

وضعیت نهایی آلفا: انبار مرکزی TSH ‏**۱۲**، بتادین **۲۰**، گاز **۱۰۰**؛ آزمایشگاه TSH ‏**۱**.

---

## ۱۱. چرخهٔ مکاتبات

در شنیای پوشش و با حساب `covhead` (OrgHead با ده قابلیت مکاتبات) اجرا می‌شود.

```
cov-corr-category ─┐
cov-corr-template ─┼─► cov-corr-outgoing (Draft)
                   │      ├─ update / updateRelations / classify
                   │      ├─ register            → Registered (+ شماره سریال سازمان)
                   │      ├─ suggestRouting
                   │      ├─ refer               → InProgress (+ ارجاع ۱)
                   │      ├─ routing add         → ارجاع ۲ (review)
                   │      ├─ routing complete    → ارجاع ۲ done
                   │      ├─ routing markRead    → ارجاع ۱
                   │      ├─ routing decide      → تأیید ارجاع ۱ (توسط covemp)
                   │      ├─ signature add ×2    → PendingSignature
                   │      ├─ signature sign ×2   → Approved
                   │      ├─ assign / markRead
                   │      ├─ send                → Sent
                   │      └─ linkEntity → getLinkedContext → getTimeline → bulkAction archive
cov-corr-incoming ──── register → refer → receive → reply → register → refer
                          → signature add → sign → send → نامه اصلی Replied می‌شود
                          → routing add (اضافی) → routing remove
cov-corr-internal ───── register → refer → complete → Archived
cov-corr-cancel ─────── cancel → bulkAction read/assign/cancel
cov-corr-secret ─────── add (Secret) → register → خواندن و طبقه‌بندی توسط Ordinary رد می‌شود
```

برای قالب‌ها، دسته‌ها و قاعده‌ها به‌ترتیب `add / get / gets / count / update /
updateRelations / duplicate / activate / renderPreview / test` اجرا می‌شود. اعلان‌ها فهرست،
شمرده، خوانده، همه‌خوانده و ارسال (dispatch) می‌شوند.

**یافته‌های طبقه‌بندی محرمانگی که به‌صورت تست منفی ثبت شده‌اند:**

| ورودی | انتظار |
|---|---|
| `cov-neg-secret-ordinary-read` | کاربر Ordinary نمی‌تواند نامه `Secret` را بخواند |
| `cov-neg-secret-classify` | طبقه‌بندی آن هم برای Ordinary رد می‌شود |
| `cov-neg-cross-org-corr` | OrgHead آلفا نمی‌تواند نامه شنیای گاما را بخواند |
| `cov-neg-send-internal` | اسناد `internal` هرگز قابل ارسال نیستند |
| `cov-neg-write-archived` | وضعیت `Archived` فقط‌خواندنی است |
| `cov-neg-reply-archived` | پاسخ به نامه بایگانی‌شده رد می‌شود |
| `cov-neg-register-twice` | ثبت شماره عملیات idempotent نیست |

---

## ۱۲. جداسازی بین‌سازمانی

هر ورودی یک **بازیگر آلفا روی داده بتا** دارد و باید شکست بخورد.

**خواندن‌ها (۱۲ مورد):** `iso-a-read-{org,unit,process,pr,budget,fiscal,account,period,costcenter,payment,receipt,journal}-b`

**نوشتن‌ها (۲۳ مورد):** `iso-a-{org-update,unit-update,process-update,process-add,pr-add,pr-update,pr-submit,budget-update,fiscal-update,account-update,period-update,costcenter-update,budget-allocation,budget-encumbrance,period-close,account-seed,post-manual,goodsreceipt,step-decision,consumption,inventory-adjust,inventory-transfer,payment-paid}-b`

پیام انتظار `You cant do this` است، به‌جز `iso-a-step-decision-b` که
`Only the unit head can submit a decision for this unit` برمی‌گرداند.

---

## ۱۳. فهرست تست‌های منفی

۸۲ ورودی فیلد `expectedFailure` دارند، دسته‌بندی‌شده بر اساس هدف:

| دسته | تعداد | پیشوند | آنچه اثبات می‌کند |
|---|---|---|---|
| محافظ چرخه حیات | ۴ | `neg-` | محافظ بایگانی و ثبت در دوره بسته (برای هر دو سازمان) |
| جداسازی بین‌تننتی | ۳۵ | `iso-` | آلفا نمی‌تواند هیچ رکورد بتا را بخواند یا بنویسد |
| دروازه نقش | ۴ | `authz-` | محدودیت‌های Employee / سرپرست انبار / سرپرست فروشگاه |
| دروازه نقش شنیای | ۱۳ | `cov-neg-*` | رد دسترسی Ordinary و Employee، ممنوعیت ساخت/حذف Manager، رد مکاتبات بین‌سازمانی |
| رد اعتبارسنجی | ۸ | `cov-neg-{invalid-objectid,missing-required,bad-enum,bad-type,missing-role,bad-credentials,unknown-act,unknown-model}` | لایه superstruct/مسیریابی درخواست‌های نامعتبر را رد می‌کند |
| رد قاعده کسب‌وکار | ۱۵ | `cov-neg-*` | فعال‌سازی/ارسال دوباره، برنده‌کردن مزایده بسته، سند نامتعادل، انتقال یا مصرف بیش از موجودی، بستن دوباره دوره، ثبت دوباره، ارسال داخلی، نوشتن روی بایگانی، حذف والد مسدود، حذف سند ناموجود |
| محرمانگی | ۳ | `cov-neg-secret-*` | نامه‌های Secret برای outsiders خواندنی یا طبقه‌بندی‌شدنی نیستند |

---

## ۱۴. چک‌لیست راستی‌آزمایی

- [ ] اجرای کامل روی دیتابیس تازه: **۷۸۸ موفق، ۸۲ شکست مورد انتظار، ۰ مشکل**.
- [ ] آلفا و بتا هرکدام ۶ درخواست خرید (۴ Completed، ۱ Rejected، ۱ Pending).
- [ ] ۴ رسید کالا و ۴ حواله پرداخت‌شده در هر سازمان.
- [ ] موجودی انبار مرکزی: TSH ‏۱۲، بتادین ۲۰، گاز ۱۰۰؛ آزمایشگاه TSH ‏۱.
- [ ] خطوط بودجه ۱ تا ۴: تخصیص منهای پرداخت، و خرج برابر مبلغ پرداخت.
- [ ] ۱۰ سند حسابداری در هر سازمان؛ تراز آزمایشی متوازن.
- [ ] دوره بسته `1405-04` از ثبت فروردین ممانعت می‌کند.
- [ ] بایگانی فرآیند عمومی تا وقتی درخواست `archive` باز است مسدود می‌ماند.
- [ ] تک‌تک ورودی‌های `iso-*`، `authz-*`، `neg-*` و `cov-neg-*` با پیام مورد انتظار شکست می‌خورند.
- [ ] **هیچ رکورد `cov-*` باقی نمی‌ماند**: سازمان شنیای، واحدها، کاربران، مکاتبات، زنجیره
      خرید، بودجه، حسابداری و ردیف‌های کاتالوگ سراسری که ساخته بود، همگی در
      `coverage_teardown` حذف می‌شوند.
- [ ] پنل ادمین دقیقاً ۲ سازمان و ۱۷ کاربر نشان می‌دهد.
- [ ] در هیچ فهرست `gets` برای کاربر دامنه‌دار، داده بین‌تننتی ظاهر نمی‌شود.

---

## پیوست الف — کلیدهای ثبت‌شده

سراسری:

```
ghostId, ghostEmail, token, userId, roleId, managerRoleId, stateId, cityId
mfr1Id, mfr2Id
tshWareTypeId, tshWareClassId, tshWareGroupId, tshWareModelId, tshWareId
betadineWareTypeId, betadineWareClassId, betadineWareGroupId, betadineWareModelId, betadineWareId
gauzeWareTypeId, gauzeWareClassId, gauzeWareGroupId, gauzeWareModelId, gauzeWareId
storeaId, storebId, storeaUserId, storebUserId, storeaHeadRoleId, storebHeadRoleId
storeaHeadToken, storebHeadToken
stuffTshAId, stuffTshBId, stuffBetadineAId, stuffGauzeAId
```

به تفکیک سازمان (`{p}` یعنی `a` یا `b`):

```
{p}OrgId
{p}HqUnitId, {p}LabUnitId, {p}WhUnitId, {p}ColdUnitId,
{p}FinUnitId, {p}ProcUnitId, {p}QaUnitId
{p}OrgHeadUserId, {p}OrgHeadRoleId, {p}OrgHeadToken
{p}LabEmpUserId, {p}LabEmpRoleId, {p}LabEmpToken
{p}WhHeadUserId, {p}WhHeadRoleId, {p}WhHeadToken
{p}ColdHeadUserId, {p}ColdHeadRoleId, {p}ColdHeadToken
{p}FinHeadUserId, {p}FinHeadRoleId, {p}FinHeadToken
{p}ProcHeadUserId, {p}ProcHeadRoleId, {p}ProcHeadToken
{p}QaHeadUserId, {p}QaHeadRoleId, {p}QaHeadToken
{p}ProcessGenId, {p}ProcessLabId, {p}ProcessBetId
{p}StepGen1Id..3, {p}StepLab1Id..4, {p}StepBet1Id..2
{p}FiscalYearId, {p}BudgetLine1Id..4
{p}InventoryAccountId, {p}PayableAccountId, {p}CogsAccountId,
{p}BankAccountId, {p}OperatingExpenseAccountId, {p}TransportAccountId
{p}PeriodId, {p}CostCenterId
{p}PrtshId, {p}PrbetId, {p}PrgauzeId, {p}PrTenderId, {p}PrRejectId, {p}PrArchiveId
{p}TenderId, {p}TenderOfferAId, {p}TenderOfferBId
{p}ReceiptTshId, {p}ReceiptBetId, {p}ReceiptGauzeId, {p}ReceiptTenderId
{p}WhInventoryTshId, {p}UnitInventoryTshId, {p}ConsumptionTshId
{p}PaymentTshId, {p}PaymentBetId, {p}PaymentGauzeId, {p}PaymentTenderId
{p}ManualEntryId
```

شنیا (`cov*` و `del*`):

```
covOrgId
covHqUnitId, covWhUnitId, covFinUnitId
covHeadUserId, covHeadRoleId, covHeadToken
covEmpUserId, covEmpRoleId, covEmpToken
covOrdUserId, covOrdToken, covOrdRoleId
covStateId, covCityId, covMfrId, covTagId, covFileId
covWareTypeId, covWareClassId, covWareGroupId, covWareModelId, covWareId
covStoreId, covStuffId
covFyId, covBlId, covAllocId, covEncId, covEnc2Id
covBankAccountId, covAcctId, covPeriodId, covCCId
covProcId, covStep1Id, covStep2Id, covProcDupId, covEmptyProcId
covPrId, covStepApprovalId, covTenderId, covTenderOfferId
covGrId, covPoId, covInvId, covSmId, covConsId, covJelId
covCatId, covCat2Id, covTplId, covTplDupId, covRuleId
covCorrId, covRoutingId, covRouting2Id, covRouting3Id
covSigId, covSig2Id, covSig3Id, covSig4Id
covCorrInId, covIncomingNumber, covReplyId, covThreadKey
covCorrIntId, covCorrCanId, covCorrRejId, covCorrPrId, covSecretId
covLinkId, covLink2Id, covNotifId
delTagId, delFileId, delStateId, delCityId, delMfrId, delStoreId
delWareTypeId, delWareClassId, delWareGroupId, delWareModelId, delWareId, delStuffId
delProcId, delStepId, delPrId, delTenderId, delOfferId, delGrId, delPoId
delInvId, delSmId, delConsId, delFyId, delBlId, delAllocId, delEncId
delAcctId, delPeriodId, delCCId, delCatId, delTplId, delRuleId
delCorrId, delLinkId, delUnitId, delUserId
```

---

## پیوست ب — یافته‌های بک‌اند

پوشش کامل، شش نقص را آشکار کرد. هر شش مورد **در همین تغییر اصلاح شده‌اند** و مجموعه تست
اکنون تک‌تک آن‌ها را اثبات می‌کند.

| # | نشانه | ریشهٔ علت | اصلاح |
|---|---|---|---|
| ۱ | در `budgetLine`، `fiscalYear`، `stuff`، `wareClass` و `wareModel` فراخوانی `updateRelations` همیشه با خطای «input must be a 24 character hex string, 12 byte Uint8Array, or an integer» شکست می‌خورد | هر هندلر `set: { _id, ...relations }` می‌گرفت و **همهٔ** کلیدهای باقی‌مانده را به‌عنوان شناسهٔ رابطه به `new ObjectId()` می‌داد. چون `activeRoleMixin` وجود `activeRoleId` (یک UUID) را اجباری می‌کند، این فیلد هم وارد حلقه می‌شد. | `activeRoleId` پیش از حلقه از ساختار خارج می‌شود: `set: { _id, activeRoleId: _activeRoleId, ...relations }` — همان الگویی که `correspondence*` و `ware` از قبل داشتند. |
| ۲ | `wareGroup.update` همیشه با خطای «Cannot read properties of undefined (reading 'field')» شکست می‌خورد | در `wareGroup.wareClasses.relatedRelations.wareGroups` فقط `type: "multiple"` اعلام شده بود و `sort` نداشت. کد `findOneAndUpdate` در لسان برای هر رابطهٔ معکوس چندمقداری مقدار `actualRelatedRel.sort.field` را می‌خواند و محافظ `undefined` ندارد. | `limit: 50` و `sort: { field: "_id", order: "desc" }` افزوده شد؛ همان قراردادی که بقیهٔ روابط معکوس این کدبیس دارند. با بازرسی کل مدل‌ها، هیچ مدل دیگری این نقص را نداشت. |

سه رفتار دیگر نقص نیستند، اما برای نوشتن ورودی باید بدانید:

- **`inventory.adjust` یک مقدار مطلق را ست می‌کند** و هیچ `StockMovement` نمی‌نویسد. فقط
  مسیرهای `addStock` / `removeStock` (رسید کالا، انتقال، مصرف) ردیف ممیزی تولید می‌کنند.
  به همین دلیل شناسهٔ حرکت‌ها در مجموعه بر اساس کالا (ware) capture می‌شود، نه واحد؛ چون
  رسید کالا، حرکت را به واحدی وابسته می‌کند که از رکورد انبار استخراج می‌شود.
- **`correspondenceRule.add` فیلد `actions[].params` را `object({})` اعلام می‌کند.**
  superstruct کلیدهای ناشناخته را رد می‌کند، بنابراین امروزه هیچ کنش قاعده‌ای نمی‌تواند
  از طریق API پارامتر بفرستد؛ مجموعه `params: {}` می‌فرستد. اگر قرار است کنش‌ها
  پیکربندی‌پذیر باشند، این اعتبارسنج باید گسترده‌تر شود.
- **جانشین‌های `correspondenceTemplate` در موتور رندر به شکل `{{key}}` هستند**، اما
  اجراکنندهٔ E2E علامت `{name}` را برای capture رزرو کرده و با ارجاع ناشناخته خطا می‌دهد.
  به همین دلیل قالب‌های این مجموعه متن ساده ذخیره می‌کنند و فقط متادیتای `variables[]` را
  اعلام می‌کنند.
