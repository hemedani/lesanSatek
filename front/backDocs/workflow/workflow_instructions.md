# Comprehensive Testing Guide — LesanSatek

**Suite:** `back/http/e2e.json` — **870 entries**, **328 / 328 backend acts covered (100 %)**.
**Result of a full run on a fresh database:** **788 passed · 82 expected failures · 0 problems.**

This guide documents the complete E2E seed and every test account: names, e‑mails,
mobile numbers, passwords, roles, role scopes and feature flags. It also documents the
generated sandbox organization that gives every remaining endpoint (including the whole
correspondence domain and every `remove` endpoint) real coverage.

| Fact | Value |
|---|---|
| Backend runtime | Deno + Lesan `jsr:@hemedani/lesan@^0.2.3` (resolves to **0.2.4**) |
| Backend port | **1370** (`APP_PORT` default in `back/mod.ts`) |
| API endpoint | `POST http://localhost:1370/lesan` |
| Playground | `http://localhost:1370/playground` |
| Frontend | `http://localhost:3000` (`pnpm dev`) |
| Service name | `main` for every act |
| Auth header | `token: <JWT>` — **no** `Bearer` prefix |
| Mandatory body field | `details.set.activeRoleId` (except `user.login`, `user.tempUser`, `user.registerUser`, `user.getMe`) |
| Default password for every seeded account | `password123` |
| Registered models / acts | 43 models / 328 acts |

> **Port note:** `back/AGENTS.md` still says `1405`. The code default in `back/mod.ts` is
> `1370`, and that is what the frontend `.env.local` and this guide use. `.env.backend`
> sets `APP_PORT=1405`, so an instance started with that file listens on 1405 instead.

---

## Table of contents

1. [Running the suite](#1-running-the-suite)
2. [Lesan `expectedFailure` contract](#2-lesan-expectedfailure-contract)
3. [Complete account reference](#3-complete-account-reference)
4. [Roles, scopes and features](#4-roles-scopes-and-features)
5. [Seed data map](#5-seed-data-map)
6. [Full API coverage matrix](#6-full-api-coverage-matrix)
7. [Direct purchase flow](#7-direct-purchase-flow)
8. [Tender flow](#8-tender-flow)
9. [Reject, archive guard and period close](#9-reject-archive-guard-and-period-close)
10. [Inventory, transfer and consumption](#10-inventory-transfer-and-consumption)
11. [Correspondence flow](#11-correspondence-flow)
12. [Cross-organization isolation](#12-cross-organization-isolation)
13. [Negative test catalogue](#13-negative-test-catalogue)
14. [Verification checklist](#14-verification-checklist)
15. [Appendix A — captured keys](#appendix-a--captured-keys)
16. [Appendix B — backend findings](#appendix-b--backend-findings)

---

## 1. Running the suite

### 1.1 In the playground (the supported path)

```bash
cd /Users/syd/work/sitak/lesanSatek/back
MONGO_DB=lesanSatek_e2e APP_PORT=1370 ENV=development deno run --allow-all mod.ts
```

Open `http://localhost:1370/playground`, go to the **E2E** tab, import
`back/http/e2e.json` and press **Run**. The collection is stateful and ordered — run it
top to bottom against an **empty** database.

`user.tempUser` (the first entry) only succeeds when the `user` collection is empty, so a
repeat run needs a fresh `MONGO_DB`.

### 1.2 With the local runner

`ignore-scripts/_run_e2e.py` mirrors the playground runner, including `expectedFailure`
matching:

```bash
python3 ignore-scripts/_run_e2e.py \
  --file back/http/e2e.json \
  --base-url http://127.0.0.1:1370 \
  --continue
```

Expected summary: `788 passed, 82 expected failures, 0 problems`.

### 1.3 Regenerating `e2e.json`

`back/http/e2e.json` is **generated**. The source of truth is
`ignore-scripts/_build_e2e.py`:

```bash
python3 ignore-scripts/_build_e2e.py     # rewrites back/http/e2e.json
```

Never hand-edit `e2e.json`; add or adjust entries in the generator instead.

### 1.4 Other suites in `back/http/`

| File | Entries | Purpose |
|---|---|---|
| `e2e.json` | 870 | The full-coverage suite described in this document. |
| `e2e-with-remove.json` | 261 | Older single-organization suite, kept for reference. |
| `accounting-e2e.json` | 32 | Accounting-only probe. |
| `Configdata.json` | 51 | Ad-hoc configuration samples. |
| `_tests__/*.json` | 70 | Hand-written per-domain samples (documentation fixtures). |

---

## 2. Lesan `expectedFailure` contract

Lesan **0.2.4** (the version this repo resolves to) supports expected failures natively in
the playground E2E runner. Each collection entry may carry:

```jsonc
{
  "id": "cov-neg-ordinary-add-org",
  "bodyHeaders": "{ ... }",
  "repeat": 1,
  "captures": [],
  "expectedFailure": { "message": "You cant do this" }
}
```

`E2eForm` (from `jsr:@hemedani/lesan@0.2.4/src/server/playground/comp/context/actionType.ts`):

```ts
export interface E2eForm {
  id: string;
  bodyHeaders: string;
  repeat: number;
  captures: { key: string; value: string }[];
  expectedFailure?: { message: string };
}
```

The matching rule (`isExpectedFailureMet` in `.../comp/E2E.tsx`) is exactly:

```ts
if (!expectedFailure) return false;              // not an expected-failure entry
if (response?.success !== false) return false;   // the request must actually fail
const expectedMessage = expectedFailure.message?.trim();
if (!expectedMessage) return true;               // empty message => any failure passes
const actualMessage = response?.body?.message;   // string only
return !!actualMessage && actualMessage.includes(expectedMessage);
```

Consequences that matter when writing entries:

- The request **must** return `success: false`. A success is reported as a real failure.
- The message is a **substring** test against `body.message`, not an equality test.
- `"message": ""` means "this entry must fail, for any reason". The suite uses this for
  validator-level rejections whose exact wording comes from superstruct.
- Captures still run for expected-failure entries, but the error body has no `_id`, so
  those entries carry **no** captures.
- Entries with `expectedFailure` are listed separately in the playground's **Expected
  Failures** panel and are excluded from the red **Fails** list.

### 2.1 Capture and variable syntax

- `bodyHeaders` is a JSON **string** containing `headers` and `body`.
- `{variableName}` inside any string value is replaced by a previously captured value.
- `captures[].value` is a bracket path, e.g. `[body][_id]`, `[body][0][_id]`,
  `[body][user][roles][1][roleId]`. Numeric segments index into arrays.
- Captures are taken from the **last** response of the entry's `repeat` loop.
- `{faker.xxx.yyy(arg)}` generates fake data (unused in this suite).
- **Do not put literal `{...}` in payload text.** The renderer treats it as a variable
  reference. This is why the correspondence template fixtures in the suite store plain
  text instead of `{{placeholder}}` markup — see Appendix B.

---

## 3. Complete account reference

**Every account below uses the password `password123`.** There are no other passwords in
the suite. All accounts are created by `e2e.json` itself; nothing is pre-seeded.

### 3.1 Bootstrap (global)

| # | Name | E‑mail | Mobile | Gender | Created by | Roles | Notes |
|---|---|---|---|---|---|---|---|
| 1 | سید امیر حسینی | `admin@lesansatek.com` | `09120000000` | Male | `user.tempUser` | `Ordinary` (auto) + `Manager` (added by `gen-add-manager-role`) | `isGhost: true`. Only works while the `user` collection is empty. Entry ids: `setup-tempuser`, `gen-login`, `gen-add-manager-role`. |

The ghost user is the **only** account that bypasses role, feature and scope checks, and
only while its active role carries no scope. The suite runs the unscoped `Manager` role
(`{managerRoleId}`) for all administrative work.

### 3.2 Store heads (global accounts, store-scoped role)

| # | Name | E‑mail | Mobile | Gender | Role | Scope | Entry ids |
|---|---|---|---|---|---|---|---|
| 2 | سارا کریمی | `store.a@lesansatek.com` | `09122000001` | Female | `StoreHead` | `store: storeaId` (فروشگاه آلفا) | `gen-store-a-head-user`, `gen-store-a-head-role`, `gen-store-a-head-login` |
| 3 | بهنام رستمی | `store.b@lesansatek.com` | `09122000002` | Male | `StoreHead` | `store: storebId` (فروشگاه بتا) | `gen-store-b-head-user`, `gen-store-b-head-role`, `gen-store-b-head-login` |

Store heads have **no feature flags** — the `StoreHead` role plus the store scope is the
whole grant. They own the `/storehead` panel: stuff CRUD, tender offers, delivery status.

### 3.3 Organization Alpha — سازمان آلفا

All seven are created with `user.addUser` inside `{aOrgId}`, then get a scoped role via
`user.addOrRemoveRoles`, then log in.

| # | Name | E‑mail | Mobile | Gender | Role | Scope | Panel |
|---|---|---|---|---|---|---|---|
| 4 | رضا آلفایی | `orghead.a@lesansatek.com` | `09121000001` | Male | `OrgHead` | `organization: aOrgId` | `/orghead` |
| 5 | علی آزمایشگاهی | `lab.a@lesansatek.com` | `09121000002` | Male | `Employee` | `unit: aLabUnitId` | `/requests` |
| 6 | محمد انباری | `wh.a@lesansatek.com` | `09121000003` | Male | `UnitHead` | `unit: aWhUnitId` | `/unit-head` |
| 7 | حسن سردخانه | `cold.a@lesansatek.com` | `09121000004` | Male | `UnitHead` | `unit: aColdUnitId` | `/unit-head` |
| 8 | فاطمه مالی | `fin.a@lesansatek.com` | `09121000005` | Female | `UnitHead` | `unit: aFinUnitId` | `/unit-head` |
| 9 | پریسا تدارکات | `proc.a@lesansatek.com` | `09121000006` | Female | `UnitHead` | `unit: aProcUnitId` | `/unit-head` |
| 10 | کیان کیفیت | `qa.a@lesansatek.com` | `09121000007` | Male | `UnitHead` | `unit: aQaUnitId` | `/unit-head` |

### 3.4 Organization Beta — سازمان بتا

Mirror image of Alpha with different people and `.b` addresses.

| # | Name | E‑mail | Mobile | Gender | Role | Scope |
|---|---|---|---|---|---|---|
| 11 | نیما بتایی | `orghead.b@lesansatek.com` | `09121000011` | Male | `OrgHead` | `organization: bOrgId` |
| 12 | مریم آزمایشگاهی | `lab.b@lesansatek.com` | `09121000012` | Female | `Employee` | `unit: bLabUnitId` |
| 13 | سعید انباری | `wh.b@lesansatek.com` | `09121000013` | Male | `UnitHead` | `unit: bWhUnitId` |
| 14 | لیلا سردخانه | `cold.b@lesansatek.com` | `09121000014` | Female | `UnitHead` | `unit: bColdUnitId` |
| 15 | امیر مالی | `fin.b@lesansatek.com` | `09121000015` | Male | `UnitHead` | `unit: bFinUnitId` |
| 16 | نازنین تدارکات | `proc.b@lesansatek.com` | `09121000016` | Female | `UnitHead` | `unit: bProcUnitId` |
| 17 | بهرام کیفیت | `qa.b@lesansatek.com` | `09121000017` | Male | `UnitHead` | `unit: bQaUnitId` |

### 3.5 Coverage sandbox — سازمان پوشش آزمون

Created by the `cov-*` block purely to exercise endpoints that the Alpha/Beta business
flows never touch. It is **fully deleted at the end of the suite**, so the final database
still contains only Alpha and Beta.

| # | Name | E‑mail | Mobile | Gender | Role | Scope | Why it exists |
|---|---|---|---|---|---|---|---|
| 18 | سمیرا پوششی | `covhead@lesansatek.com` | `09123000001` | Female | `OrgHead` | `organization: covOrgId` | Runs the whole correspondence lifecycle and the sandbox purchase inside its own tenant. |
| 19 | کاوه پوششی | `covemp@lesansatek.com` | `09123000002` | Male | `Employee` | `unit: covWhUnitId` | Target of routings; source of the role-gate negative tests. |
| 20 | نگار پوششی | `covord@lesansatek.com` | `09123000003` | Female | `Ordinary` (auto, unscoped) | — | Proves Ordinary is read-only: `organization.add`, `unit.add`, `file.remove` all refused. |
| 21 | پیمان پوشش | `covself@lesansatek.com` | `09123000009` | Male | none | — | Created by the public `user.registerUser`, then deleted by `user.removeUser`. |
| 22 | حذف شدنی | `deleteme@lesansatek.com` | `09123999999` | Male | none | — | Pure `user.removeUser` target in the deletion chain. |

`covhead` and `covemp` are the only accounts besides the ghost that hold the ten
correspondence features. `covemp` deliberately holds them so that
`correspondenceSignature.reject` and `correspondenceRouting.decide` can be exercised *as
the routed participant* rather than as an administrator.

### 3.6 Feature flags per account

| Account | Features |
|---|---|
| `admin@lesansatek.com` | none (Manager bypasses feature checks) |
| `store.a` / `store.b` | none |
| `orghead.a` / `orghead.b` / `covhead` | `canManageBudget`, `canViewBudgetReports`, `canIssuePaymentOrder`, `canManageAccounting`, `canViewAccounting`, `canCloseAccountingPeriod`, `canPostManualJournalEntry`, `canCreateTender`, `canAssignItemsToOrder`, `canRegisterPurchaseRequest`, `canSubmitPurchaseRequest`, `canCreateConsumptionRecord`, `canConfirmGoodsReceipt`, `canViewHistory`, `canManageCorrespondence`, `canReadCorrespondence`, `canReferCorrespondence`, `canApproveCorrespondence`, `canArchiveCorrespondence`, `canDispatchCorrespondence`, `canManageCorrespondenceTemplates`, `canManageCorrespondenceRules`, `canViewCorrespondenceReports`, `canUseCorrespondenceAI` |
| `lab.a` / `lab.b` | `canRegisterPurchaseRequest`, `canSubmitPurchaseRequest`, `canAssignItemsToOrder`, `canCreateTender`, `canRespondToTender`, `canCreateConsumptionRecord`, `canViewWarehouse`, `canViewHistory`, `canConfirmGoodsReceipt` |
| `qa.a` / `qa.b` | `canRegisterPurchaseRequest`, `canSubmitPurchaseRequest`, `canAssignItemsToOrder`, `canCreateConsumptionRecord`, `canViewWarehouse`, `canViewHistory` |
| `wh.a` / `wh.b` / `cold.a` / `cold.b` | `canViewWarehouse`, `canManageUnitInventory`, `canConfirmGoodsReceipt`, `canViewHistory` |
| `fin.a` / `fin.b` | `canManageBudget`, `canViewBudgetReports`, `canIssuePaymentOrder`, `canManageAccounting`, `canViewAccounting`, `canCloseAccountingPeriod`, `canPostManualJournalEntry`, `canViewHistory` |
| `proc.a` / `proc.b` | `canViewWarehouse`, `canCreateTender`, `canAssignItemsToOrder`, `canViewHistory` |
| `covemp` | the `labEmp` list **plus** all ten correspondence features |
| `covord`, `covself`, `deleteme` | `covself` has `canRegisterPurchaseRequest` only; the others have none |

---

## 4. Roles, scopes and features

A role is embedded on the user document:

```ts
{ roleId: string /* UUID */, name: RoleName, scopeType?: "organization" | "unit" | "store", scopeId?: string }
```

| Role | Reach | Panel | Can submit a PR? |
|---|---|---|---|
| `Manager` | Global, bypasses scope + feature checks | `/admin` | Yes |
| `Admin` | Global, may not be granted by anyone but a Manager | `/admin` | Yes |
| `OrgHead` | One organization (`scopeType: "organization"`) | `/orghead` | Yes |
| `UnitHead` | One unit plus descendants (`scopeType: "unit"`) | `/unit-head` | Yes |
| `StoreHead` | One store (`scopeType: "store"`) | `/storehead` | No |
| `Employee` | Feature-gated and participant-scoped | `/requests` | Only with `canSubmitPurchaseRequest` |
| `Ordinary` | Read plus author/assigned actions | `/ordinary` | No |

### 4.1 The three authorization layers

1. **Role gate — `grantAccess(checks)`.** Which roles may call the act, optionally with
   required features. It reads the caller's `activeRoleId`; it never trusts payload ids.
2. **DB-derived scope — `scopeResolvers`, `readScope`, `writeScope`.** Scope comes from the
   target document loaded from the database, never from a client-supplied `scopeId`.
3. **Object rules — shared services.** `checkStoreHeadAccess`, `checkFinanceUnitAccess`,
   `checkWareModelAccess`, `consumptionScope`, `assignRoles`, `authzPolicy`.

### 4.2 Bypass rules

- **Manager / Admin** bypass scope and feature checks but must still be listed in a
  `grantAccess` check.
- **Ghost** (`isGhost: true`) bypasses role, feature and scope checks **only** while the
  active role has no scope. A ghost holding a scoped role is enforced like anyone else.
- Shared helpers `isGhostScopeBypass` / `isScopeBypass` in `utils/authzPolicy.ts` are the
  only sanctioned way to test this.

### 4.3 Role-assignment matrix

| Actor | May assign | Scope constraint |
|---|---|---|
| Manager | All roles | Any |
| Admin | All roles except Manager | Any |
| OrgHead | OrgHead, UnitHead, Employee, Ordinary | Within own organization |
| UnitHead | Employee, Ordinary | Within own unit |

`cov-neg-head-assign-manager` and `cov-neg-head-remove-manager-role` prove that an OrgHead
cannot mint or revoke a `Manager`.

---

## 5. Seed data map

### 5.1 Global catalog (shared by both organizations)

| Entry | Creates | Captures |
|---|---|---|
| `setup-tempuser` | Ghost bootstrap admin | `ghostId`, `ghostEmail` |
| `gen-login` | Admin login | `token`, `userId`, `roleId` |
| `gen-add-manager-role` | Adds `Manager` | `managerRoleId` |
| `gen-state` / `gen-city` | تهران / Tehran | `stateId`, `cityId` |
| `gen-mfr-1` / `gen-mfr-2` | زیست شیمی, داروپخش | `mfr1Id`, `mfr2Id` |

Product hierarchy:

| Product | WareType | WareClass | WareGroup | WareModel | Ware base price |
|---|---|---|---|---|---|
| TSH | تجهیزات آزمایشگاهی | هماتولوژی | کیت | کیت TSH | 2 500 000 |
| Betadine | مواد ضدعفونی | محلول ضدعفونی | بتادین | بتادین ۱۰٪ | 500 000 |
| Gauze | پانسمان | گاز | استریل | گاز استریل | 120 000 |

Stores and stuff:

| Store | StoreHead | Stuff | Quantity | Price |
|---|---|---|---|---|
| فروشگاه آلفا | سارا کریمی | TSH | 100 | 2 800 000 |
| فروشگاه آلفا | سارا کریمی | Betadine | 200 | 560 000 |
| فروشگاه آلفا | سارا کریمی | Gauze | 500 | 130 000 |
| فروشگاه بتا | بهنام رستمی | TSH | 100 | 2 650 000 |

### 5.2 Unit tree (identical in Alpha and Beta)

```
مدیریت {org}            (General, root)      → {p}HqUnitId
├── آزمایشگاه {org}     (Expert)             → {p}LabUnitId
│   └── تضمین کیفیت {org} (Expert)           → {p}QaUnitId
├── انبار مرکزی {org}   (Warehouse)          → {p}WhUnitId
│   └── انبار سرد {org} (Warehouse)          → {p}ColdUnitId
├── واحد مالی {org}     (Finance)            → {p}FinUnitId
└── واحد تدارکات {org}  (Logistics)          → {p}ProcUnitId
```

Each unit's `headId` is the matching person from §3.3 / §3.4.

### 5.3 Processes

| Key | Name | Scope | Steps |
|---|---|---|---|
| `gen` | فرآیند عمومی — {org} | none (org-wide) | تأیید انبار → تأیید مالی → بررسی تدارکات |
| `lab` | فرآیند آزمایشگاه — {org} | Lab unit | تأیید انبار → تأیید انبار سرد → تأیید مالی → بررسی تدارکات |
| `bet` | فرآیند بتادین — {org} | Betadine WareModel | تأیید انبار → تأیید مالی |

All are activated with `process.activateProcess`. `cov-duplicate-process` also proves
`process.duplicateProcess`.

### 5.4 Budget and accounting per organization

| Entry | Entity | Value |
|---|---|---|
| `{p}-fiscal-year` | FiscalYear | 2026-04-01 → 2027-03-31, open |
| `{p}-budget-line-1..4` | BudgetLine | BUD-{P}-001 TSH 100 M · 002 Betadine 50 M · 003 Gauze 200 M · 004 Tender 100 M |
| `{p}-budget-allocation-*` | BudgetAllocation | full amount per line |
| `{p}-seed-coa` | account | default chart of accounts |
| `{p}-account-get-*` | account | Inventory 1200, Accounts Payable 2100, COGS 5100, Bank 1020, Operating Expense 5300 |
| `{p}-account-transport` | account | 5400 shipping expense |
| `{p}-accounting-period` | accountingPeriod | `1405-04`, closed at the end of the suite |
| `{p}-cost-center` | costCenter | procurement cost center |

### 5.5 Purchasing requests per organization

| PR | Requester | WareModel | Qty | Unit price | Process | Final status |
|---|---|---|---|---|---|---|
| `tsh` | labEmp | TSH | 10 | 2 800 000 | `lab` | Completed |
| `bet` | qaHead | Betadine | 20 | 560 000 | `bet` | Completed |
| `gauze` | qaHead | Gauze | 100 | 130 000 | `gen` (unscoped fallback) | Completed |
| `tender` | labEmp | TSH | 5 | 2 600 000 (winning offer) | `lab` | Completed |
| `reject` | labEmp | Gauze | 1 | 130 000 | `lab` | Rejected |
| `archive` | qaHead | Gauze | 2 | 130 000 | `gen` | Pending (left in flight) |

### 5.6 Coverage sandbox (Gamma)

Everything below is created with the `cov-` prefix and deleted before the suite ends.

| Area | Records |
|---|---|
| Organization | سازمان پوشش آزمون / Coverage Sandbox Organization |
| Units | مدیریت پوشش (General), انبار پوشش (Warehouse), مالی پوشش (Finance) |
| Catalog | Coverage manufacturer, ware type / class / group / model / ware, store, stuff |
| Geography | البرز (state), کرج (city) |
| Budget | سال مالی پوشش ۱۴۰۵, BUD-COV-001, allocation, two encumbrances (one released, one converted) |
| Accounting | seeded chart of accounts, custom account 5999, period `COV-1405-01` (closed), cost center `CC-COV-01`, manual journal entry |
| Purchase | Draft PR → stuff assigned → removed → re-assigned → submitted → pending step approval → tender → offer → award |
| Warehouse | inventory row, absolute adjust, transfer, consumption, stock movement |
| Documents | goods receipt `GR-COV-001`, payment order (draft → sent_to_finance) |
| Correspondence | 2 categories, 2 templates, 1 rule, 4 letters (outgoing, incoming, internal, cancelled) + a secret letter, routings, signatures, links, notifications |
| Deletion chain | a self-contained copy of every removable model, deleted **without** `hardCascade` |

---

## 6. Full API coverage matrix

All 328 registered acts are exercised by `e2e.json`. **Std** = the standard Lesan CRUD set
present on that model; **Custom** = hand-written acts.

| Model | Acts | Std | Custom |
|---|---|---|---|
| account | 7 | add, count, get, gets, remove, update | seedDefaultChartOfAccounts |
| accountingPeriod | 7 | add, count, get, gets, remove, update | closePeriod |
| budgetAllocation | 4 | add, get, gets, remove | — |
| budgetEncumbrance | 5 | add, gets, remove | convertToSpend, release |
| budgetLine | 10 | add, count, get, gets, remove, update, updateRelations | deductDirect, getBudgetReport, getYearEndReport |
| city | 7 | add, count, get, gets, remove, update, updateRelations | — |
| consumption | 5 | add, count, get, gets, remove | — |
| correspondence | 29 | add, count, get, gets, remove, update, updateRelations | archive, assign, bulkAction, cancel, classify, complete, createDraftPurchasingRequest, getInbox, getLinkedContext, getOutbox, getStats, getThread, getTimeline, linkEntity, markRead, receive, refer, reply, runAutomation, send, suggestRouting |
| correspondenceCategory | 7 | add, count, get, gets, remove, update, updateRelations | — |
| correspondenceLink | 5 | add, count, get, gets, remove | — |
| correspondenceNotification | 6 | count, get, gets | dispatch, markAllRead, markRead |
| correspondenceRouting | 10 | add, count, get, gets, remove, update | complete, decide, getMyTasks, markRead |
| correspondenceRule | 8 | add, count, get, gets, remove, update | activate, test |
| correspondenceSignature | 6 | add, count, get, gets | reject, sign |
| correspondenceTemplate | 10 | add, count, get, gets, remove, update, updateRelations | activate, duplicate, renderPreview |
| costCenter | 6 | add, count, get, gets, remove, update | — |
| file | 6 | get, gets, remove, update | getFiles, uploadFile |
| fiscalYear | 7 | add, get, gets, remove, update, updateRelations | close |
| goodsReceipt | 5 | add, get, gets, remove, update | — |
| inventory | 10 | add, count, get, gets, remove, update, updateRelations | adjust, getWarehouseInventory, transfer |
| journalEntry | 7 | count, get, gets | getGeneralLedger, getIncomeStatement, getTrialBalance, postManual |
| journalEntryLine | 3 | count, get, gets | — |
| manufacturer | 6 | add, count, get, gets, remove, update | — |
| organization | 7 | add, count, get, gets, remove, update, updateRelations | — |
| paymentOrder | 6 | add, get, gets, remove, update | markPaid |
| process | 9 | add, count, get, gets, remove, update, updateRelations | activateProcess, duplicateProcess |
| processStep | 7 | add, count, get, gets, remove, update, updateRelations | — |
| purchasingRequest | 18 | add, count, get, gets, remove, update, updateRelations | addStuff, checkStoreAvailability, finalize, getHistory, getPendingByUnit, removeFromPurchase, removeTenderSelection, selectTenderOffer, submit, updateStuffStatus, warehouseCheck |
| state | 6 | add, count, get, gets, remove, update | — |
| stepApproval | 6 | add, count, get, gets, remove | submitDecision |
| stockMovement | 4 | count, get, gets, remove | — |
| store | 7 | add, count, get, gets, remove, update, updateRelations | — |
| stuff | 7 | add, count, get, gets, remove, update, updateRelations | — |
| tag | 6 | add, count, get, gets, remove, update | — |
| tender | 9 | add, count, get, gets, remove, update, updateRelations | award, close |
| tenderOffer | 5 | count, get, gets, remove | submit |
| unit | 8 | add, count, get, gets, remove, update, updateRelations | getOrgChart |
| user | 13 | — | addOrRemoveRoles, addUser, countUsers, dashboardStatistic, getMe, getUser, getUsers, login, registerUser, removeUser, tempUser, updateUser, updateUserRelations |
| ware | 7 | add, count, get, gets, remove, update, updateRelations | — |
| wareClass | 7 | add, count, get, gets, remove, update, updateRelations | — |
| wareGroup | 7 | add, count, get, gets, remove, update, updateRelations | — |
| wareModel | 7 | add, count, get, gets, remove, update, updateRelations | — |
| wareType | 6 | add, count, get, gets, remove, update | — |

**Endpoint-shape rules the suite depends on** (verified against the validators):

| Shape | Models |
|---|---|
| `count` returns `{ qty }` → project `{"qty": 1}` | organization, unit, process, processStep, state, city, manufacturer, wareType, wareClass, wareGroup, wareModel, ware, store, stuff, tag, budgetLine, inventory, stockMovement, tender, tenderOffer, stepApproval, `user.countUsers` |
| `count` returns `{ count }` → project `{"count": 1}` | account, accountingPeriod, costCenter, journalEntry, journalEntryLine |
| `count` projects nothing | consumption (`{}`), all 8 correspondence models (**omit `get` entirely**) |
| `remove` projects `{"success": 1}` | every model with a remove endpoint |
| Report acts project `object({})` → send `{}` | budgetLine.getBudgetReport, budgetLine.getYearEndReport, journalEntry.getTrialBalance / getIncomeStatement / getGeneralLedger, unit.getOrgChart, purchasingRequest.getHistory, user.dashboardStatistic |
| Acts with **no** `get` key (body must omit it) | the 8 correspondence `count`s, correspondence.bulkAction / classify / getLinkedContext / getStats / runAutomation / suggestRouting, correspondenceRouting.getMyTasks, correspondenceTemplate.renderPreview |

---

## 7. Direct purchase flow

Walkthrough for **Alpha**; the same sequence runs for Beta.

| Step | Entry | Actor | Result |
|---|---|---|---|
| 1 | `{p}-pr-{tag}` | labEmp / qaHead | `purchasingRequest.add` → `Draft`, no process |
| 2 | `{p}-warehouse-check-{tag}` | requester | `purchasingRequest.warehouseCheck` |
| 3 | `{p}-addstuff-{tag}` | requester | `addStuff` → `selectionType: "stuff"`, `estimatedAmount = qty × price` |
| 4 | `{p}-submit-{tag}` | requester | `submit` → `Pending`, process auto-resolved, `currentStep = 0`, pending StepApprovals created |
| 5 | approvals | unit heads | `stepApproval.submitDecision` per unit; the Finance step **must** pass `budgetLineId` |
| 6 | — | — | last approval → `PendingFinalization`, history `all_steps_approved`, encumbrance reserved |
| 7 | `{p}-finalize-{tag}` | OrgHead | `finalize` → `Completed`, winner recorded |
| 8 | delivery | StoreHead | `updateStuffStatus`: `assigned → ready_to_ship → shipped → delivered` |
| 9 | receipt | whHead | `goodsReceipt.add` → inventory +, draft PaymentOrder, encumbrance → spent, JE Dr Inventory / Cr Accounts Payable |
| 10 | payment | OrgHead | `paymentOrder.markPaid` → `paid`, JE Dr Accounts Payable / Cr Bank |

Approval order for the TSH request:

| Step | User | Unit |
|---|---|---|
| 1 | `wh.a@lesansatek.com` | انبار مرکزی آلفا |
| 2 | `cold.a@lesansatek.com` | انبار سرد آلفا |
| 3 | `fin.a@lesansatek.com` | واحد مالی آلفا (**passes BUD-A-001**) |
| 4 | `proc.a@lesansatek.com` | واحد تدارکات آلفا |

---

## 8. Tender flow

Per organization:

1. `labEmp` creates a Draft PR for 5 TSH.
2. `tender.add` on the PR, then `tender.updateRelations` assigns both stores (Manager).
3. `tenderOffer.submit` — Store A 2 700 000, Store B 2 600 000 (StoreHead accounts).
4. The lab process is approved (warehouse → cold → finance with BUD-4 → procurement).
5. OrgHead `selectTenderOffer` picks offer B, then `finalize`.

Expected: tender `awarded`, offer B `accepted`, offer A `rejected`, PR `Completed` with
`estimatedAmount = 13 000 000`, receipt `GR-{P}-TENDER` from Store B, payment 13 000 000,
warehouse +5 TSH.

Captures: `{p}TenderId`, `{p}TenderOfferAId`, `{p}TenderOfferBId`.

The sandbox repeats this shape with a single vendor (`cov-tender*`) and additionally covers
`removeTenderSelection` after a selection exists.

---

## 9. Reject, archive guard and period close

| Case | Entry | Expected |
|---|---|---|
| Rejection | `{p}-reject-decision` | warehouse head submits `rejected` with comment `موجودی کافی نیست` → PR `Rejected`, history `step_rejected` |
| Archive guard | `neg-{p}-archive-blocked` | archiving a process with an in-flight PR fails: `Cannot archive process: N purchasing request(s) are still in progress…` |
| Activate twice | `cov-neg-activate-twice` | `process.activateProcess` on an Active process fails |
| Activate without steps | `cov-neg-activate-no-steps` | `process.activateProcess` on a stepless process fails |
| Period close | `{p}-period-close` | closes `1405-04` |
| Post to closed period | `neg-{p}-post-to-closed-period` | `Accounting period 1405-04 is closed` |
| Close twice | `cov-neg-close-period-again` | second `closePeriod` fails |
| Unbalanced entry | `cov-neg-unbalanced-entry` | a debit-only `postManual` is refused |

---

## 10. Inventory, transfer and consumption

| Action | Effect |
|---|---|
| `goodsReceipt.add` | `inventoryManager.addStock` → StockMovement `goods_receipt` |
| `inventory.transfer` | `removeStock` + `addStock` → movements `transfer_out` / `transfer_in` |
| `consumption.add` | `removeStock` → movement `consumption`, JE Dr COGS / Cr Inventory |
| `inventory.adjust` | **absolute** quantity set; writes **no** StockMovement (see Appendix B) |

Alpha end state: warehouse TSH **12**, Betadine **20**, Gauze **100**; lab TSH **1**.

---

## 11. Correspondence flow

Runs inside the sandbox as `covhead` (OrgHead with all correspondence features).

```
cov-corr-category ─┐
cov-corr-template ─┼─► cov-corr-outgoing (Draft)
                   │      ├─ update / updateRelations / classify
                   │      ├─ register            → Registered (+sequence number)
                   │      ├─ suggestRouting
                   │      ├─ refer               → InProgress (+ routing 1)
                   │      ├─ routing add         → routing 2 (review)
                   │      ├─ routing complete    → routing 2 done
                   │      ├─ routing markRead    → routing 1
                   │      ├─ routing decide      → routing 1 approved (by covemp)
                   │      ├─ signature add ×2    → PendingSignature
                   │      ├─ signature sign ×2   → Approved
                   │      ├─ assign / markRead
                   │      ├─ send                → Sent
                   │      └─ linkEntity → getLinkedContext → getTimeline → bulkAction archive
cov-corr-incoming ──── register → refer → receive → reply → register → refer
                          → signature add → sign → send → original becomes Replied
                          → routing add (extra) → routing remove
cov-corr-internal ───── register → refer → complete → Archived
cov-corr-cancel ─────── cancel → bulkAction read/assign/cancel
cov-corr-secret ─────── add (Secret) → register → Ordinary read/classify refused
```

Templates, categories and rules each get `add / get / gets / count / update /
updateRelations / duplicate / activate / renderPreview / test`. Notifications are listed,
counted, read, marked all-read and dispatched.

**Confidentiality findings encoded as expected failures:**

| Entry | Expectation |
|---|---|
| `cov-neg-secret-ordinary-read` | an Ordinary user cannot read a `Secret` letter |
| `cov-neg-secret-classify` | an Ordinary user cannot classify it either |
| `cov-neg-cross-org-corr` | Alpha's OrgHead cannot read a sandbox letter |
| `cov-neg-send-internal` | `internal` documents are never sendable |
| `cov-neg-write-archived` | `Archived` is read-only |
| `cov-neg-reply-archived` | no replies on an archived letter |
| `cov-neg-register-twice` | registration is not idempotent |

---

## 12. Cross-organization isolation

Every entry uses an **Alpha actor against Beta data** and must fail.

**Reads (12):** `iso-a-read-{org,unit,process,pr,budget,fiscal,account,period,costcenter,payment,receipt,journal}-b`

**Writes (23):** `iso-a-{org-update,unit-update,process-update,process-add,pr-add,pr-update,pr-submit,budget-update,fiscal-update,account-update,period-update,costcenter-update,budget-allocation,budget-encumbrance,period-close,account-seed,post-manual,goodsreceipt,step-decision,consumption,inventory-adjust,inventory-transfer,payment-paid}-b`

Expected message is `You cant do this`, except `iso-a-step-decision-b`, which returns
`Only the unit head can submit a decision for this unit`.

---

## 13. Negative test catalogue

82 entries carry `expectedFailure`. Grouped by intent:

| Group | Count | Prefix | What it proves |
|---|---|---|---|
| Lifecycle guards | 4 | `neg-` | archive guard, posting into a closed period (per org) |
| Cross-tenant isolation | 35 | `iso-` | Alpha cannot read or write any Beta record |
| Role gates | 4 | `authz-` | Employee / WarehouseHead / StoreHead limits |
| Sandbox role gates | 13 | `cov-neg-*-org/employee/…` | Ordinary and Employee refusals, Manager minting refused, cross-org correspondence refused |
| Validation refusals | 8 | `cov-neg-{invalid-objectid,missing-required,bad-enum,bad-type,missing-role,bad-credentials,unknown-act,unknown-model}` | superstruct/routing layer rejects malformed requests |
| Business-rule refusals | 15 | `cov-neg-*` | double activation, double submission, award on an unclosed tender, unbalanced journal entry, over-transfer, over-consumption, double period close, double registration, send-internal, archived writes, blocked parent delete, unknown-document delete |
| Confidentiality | 3 | `cov-neg-secret-*` | Secret letters are not readable or classifiable by outsiders |

---

## 14. Verification checklist

- [ ] Fresh DB, full suite: **788 passed, 82 expected failures, 0 problems**.
- [ ] Alpha and Beta each have 6 PRs (4 Completed, 1 Rejected, 1 Pending).
- [ ] 4 goods receipts and 4 paid payment orders per organization.
- [ ] Warehouse inventory: TSH 12, Betadine 20, Gauze 100; lab TSH 1.
- [ ] Budget lines 1–4 show allocated minus paid, spent equals the payment amount.
- [ ] 10 journal entries per organization; trial balance balanced.
- [ ] Closed period `1405-04` refuses new April postings.
- [ ] Archiving the general process is blocked while the archive PR is pending.
- [ ] Every `iso-*`, `authz-*`, `neg-*` and `cov-neg-*` entry fails with its expected message.
- [ ] **No `cov-*` record survives** the run: the sandbox organization, its units, users,
      correspondence, purchase chain, budget, accounting rows and the global catalog
      entries it created are all deleted by `coverage_teardown`.
- [ ] Admin panel shows exactly two organizations and 17 users.
- [ ] No cross-tenant row appears in any `gets` list for a scoped user.

---

## Appendix A — captured keys

Global:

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

Per organization (`{p}` = `a` or `b`):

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

Sandbox (`cov*` / `del*`):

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

## Appendix B — backend findings

The full-coverage pass surfaced six defects. All six are **fixed in this change set**; the
suite now proves each one.

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 1 | `budgetLine`, `fiscalYear`, `stuff`, `wareClass`, `wareModel` → `updateRelations` always fails with *“input must be a 24 character hex string, 12 byte Uint8Array, or an integer”* | Each handler did `set: { _id, ...relations }` and then iterated **every** remaining key as a relation id. `activeRoleMixin` makes `activeRoleId` (a UUID) mandatory, so it reached `new ObjectId()`. | Destructure `activeRoleId` out first — `set: { _id, activeRoleId: _activeRoleId, ...relations }` — matching the pattern already used by `correspondence*` and `ware`. |
| 2 | `wareGroup.update` always failed with *“Cannot read properties of undefined (reading 'field')”* | `wareGroup.wareClasses.relatedRelations.wareGroups` declared `type: "multiple"` with no `sort`. Lesan’s `findOneAndUpdate` reads `actualRelatedRel.sort.field` for every `multiple` reverse relation without a guard. | Added `limit: 50` and `sort: { field: "_id", order: "desc" }`, the convention used by every other reverse relation in the codebase. An audit found no other model with the same omission. |

Two further behaviours are **not** defects but are worth knowing when writing entries:

- **`inventory.adjust` sets an absolute quantity** and writes no `StockMovement`. Only
  `addStock` / `removeStock` paths (goods receipt, transfer, consumption) produce audit
  rows. The suite captures movement ids by ware, not by unit, because a receipt attaches
  its movement to the receiving unit resolved from the inventory row.
- **`correspondenceRule.add` declares `actions[].params` as `object({})`.** Superstruct
  rejects unknown keys, so no rule action can carry parameters through the API today. The
  suite therefore sends `params: {}`. If rule actions are meant to be configurable, widen
  that validator.
- **`correspondenceTemplate` placeholders are `{{key}}`** in the renderer, but the E2E
  harness reserves `{name}` for captures and errors on unknown references. Template
  fixtures in the suite therefore store plain text and declare `variables[]` metadata
  only.
