# Front-end E2E suite (Playwright)

Browser tests that exercise the real Next.js app against a real backend and
MongoDB. The goal is a safety net that catches regressions on **every panel and
every route** whenever a feature lands.

## Prerequisites

| Service | Command | Port |
|---|---|---|
| MongoDB | `mongod` (already running locally) | 27017 |
| Backend | `cd back && deno task bc-dev` | 1370 |
| Frontend | `cd front && pnpm dev` | 3000 |

Playwright can boot the frontend itself (`webServer` in `playwright.config.ts`)
and the backend too:

```bash
E2E_START_BACKEND=1 pnpm test:e2e
```

## Running

```bash
cd front

pnpm test:e2e              # whole suite (setup project + chromium)
pnpm test:e2e:ui           # interactive UI mode
pnpm test:e2e:headed       # watch it happen
pnpm test:e2e:report       # open the last HTML report
```

Useful filters:

```bash
npx playwright test e2e/specs/unit-head-pending-approvals.spec.ts
npx playwright test --grep "pending approvals"
npx playwright test --project=chromium --workers=4
```

### Watching a run

```bash
pnpm test:e2e:headed                  # real browser windows
E2E_SLOWMO=250 pnpm test:e2e:headed   # 250 ms between actions
pnpm test:e2e:ui                      # time-travel UI: step, rewind, inspect DOM
```

`E2E_HEADED=1` does the same as `--headed` for scripts. Keep `E2E_WORKERS=1`
(the default) — several windows at once are hard to follow and the specs share
one MongoDB.

`test:e2e:ui` is usually the better debugging tool: it keeps a DOM snapshot and
network log per step, so you can scrub back to the exact moment an assertion
failed instead of re-running the spec.

`E2E_VIDEO=1` records failures, but it needs Playwright's bundled ffmpeg — run
`pnpm test:e2e:install` first, or it fails to start.

### Browsers

`pnpm test:e2e:install` downloads the bundled Chromium. The config picks a
browser automatically:

1. `PLAYWRIGHT_CHANNEL`, when set — `chrome` or `chromium`.
2. The bundled build, when the Playwright cache holds a `chromium*` directory.
3. Otherwise a locally installed Google Chrome, with a one-line notice.

So `pnpm test:e2e` works on a fresh checkout that has Chrome even when the
download is blocked (a sandbox that cannot write to `~/Library/Caches`, for
instance). If neither browser is present, Playwright raises its own
«please run `playwright install`» error.

**Why not Lightpanda or Obscura?** Both are headless-only engines built for
scraping and AI agents — neither can open a window, so neither can satisfy the
"watch it happen" goal. They are also too incomplete for this suite:

| | Lightpanda | Obscura |
|---|---|---|
| Visible window | none ("no graphical rendering engine") | none (HTTP `live-view` tab only) |
| CSS layout / paint | **absent** — PNG/PDF dumps are text-only | present, self-described as evolving |
| Playwright | via CDP, implied only | via `connectOverCDP`, "actively improved" |

`toBeVisible()`, popover placement measured from real geometry, and recharts
SVGs that size themselves all need a renderer that computes layout. Under
Lightpanda those assertions degrade into DOM-presence checks; under Obscura they
would test a different engine than users run. They also cannot be plugged into
the config's `use.storageState` auth model — `connectOverCDP` needs a custom
`browser` fixture, which loses per-test isolated contexts.

If you still want to experiment, start one of them (`obscura serve --port 9222`)
and swap the `browser` fixture for
`chromium.connectOverCDP("ws://127.0.0.1:9222")` in a throwaway spec — but keep
the Chromium project as the source of truth.

### Mutating tests

`specs/purchasing-lifecycle.spec.ts` writes to the database (it creates a Draft
and approves a pending request). It is skipped unless explicitly enabled:

```bash
E2E_ALLOW_MUTATIONS=1 pnpm test:e2e
```

Reseed the fixture data afterwards (from the repo root):

```bash
python3 ignore-scripts/_run_e2e.py --base-url http://127.0.0.1:1370
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:3000` | App under test |
| `E2E_BACKEND_URL` | `http://localhost:1370` | Lesan API used for fixtures/cross-checks |
| `E2E_START_BACKEND` | unset | `1` boots the Deno backend via `webServer` |
| `E2E_ALLOW_MUTATIONS` | unset | `1` enables write-path specs |
| `E2E_WORKERS` | `1` | Parallelism (keep at 1 for the shared DB) |
| `PLAYWRIGHT_CHANNEL` | unset | e.g. `chrome` to use an installed browser |
| `E2E_VIDEO` | unset | `1` records video (needs the ffmpeg binary) |

## How authentication works

`setup/auth.setup.ts` signs each persona in **through the backend API**, picks
the exact role to activate, and writes `e2e/.auth/<persona>.json`
(storage state) plus `<persona>.meta.json` (roles + feature flags).

Specs then declare who they are:

```ts
test.use({ storageState: storageStateFor("unitHeadWarehouse") })
```

The real login form is still covered end-to-end in `specs/auth.spec.ts`.

Seed accounts (all use `password123`, see `support/personas.ts`):

| Persona | Email | Role |
|---|---|---|
| `manager` | `admin@lesansatek.com` | Manager |
| `orgHead` | `orghead.a@lesansatek.com` | OrgHead (سازمان آلفا) |
| `unitHeadWarehouse` | `wh.a@lesansatek.com` | UnitHead (انبار مرکزی آلفا) |
| `unitHeadFinance` | `fin.a@lesansatek.com` | UnitHead (واحد مالی آلفا) |
| `storeHead` | `store.a@lesansatek.com` | StoreHead (فروشگاه آلفا) |
| `storeHeadBeta` | `store.b@lesansatek.com` | StoreHead (فروشگاه بتا) — second tenant |
| `employee` | `lab.a@lesansatek.com` | Employee (آزمایشگاه آلفا) |

`storeHeadBeta` exists purely so vendor isolation can be proven with a real
second session instead of inferring it from the absence of foreign rows.

## Layout

```
e2e/
├── setup/auth.setup.ts          # one storage state per persona
├── support/
│   ├── personas.ts              # seed accounts + panels
│   ├── api.ts                   # Lesan RPC client, storage state, queue helpers
│   ├── page-health.ts           # crash detection + "wait for settled content"
│   ├── domain.ts                # Persian numbers, entity counts, table lookup
│   ├── correspondence.ts        # letters: create/refer/sign, inbox totals, stats
│   ├── a11y.ts                  # finds form controls with no accessible name
│   └── new-request-form.ts      # selectors for the new-request form
└── specs/
    ├── auth.spec.ts                     # login / logout / guards
    ├── public-pages.spec.ts             # marketing pages, docs, registration
    ├── navigation-smoke.spec.ts         # crawls every sidebar route per persona
    ├── unit-head-pending-approvals.spec.ts  # regression: "در انتظار تأیید"
    ├── admin-master-data.spec.ts        # every admin catalogue: list/search/create/edit
    ├── accounting.spec.ts               # accounts, journals, periods, reports
    ├── inventory.spec.ts                # stock, adjustments, transfers, movements
    ├── procurement.spec.ts              # requests → tenders → receipts → payments
    ├── budget.spec.ts                   # fiscal years, budget lines, reports
    ├── panels.spec.ts                   # admin / orghead / storehead / employee data
    ├── a11y-forms.spec.ts               # every create-form control has a name
    ├── purchasing-lifecycle.spec.ts     # create draft → approve (opt-in)
    ├── ui-shell.spec.ts                 # RTL, active nav, palette, mobile drawer
    ├── correspondence.spec.ts           # route crawl, inbox tabs, compose validation
    ├── correspondence-document.spec.ts  # letter sheet, info, timeline, confidentiality
    ├── correspondence-inbox.spec.ts     # outbox filters, pagination, drafts, bulk bar
    ├── correspondence-tasks.spec.ts     # routing tasks + notification bell
    ├── correspondence-reports.spec.ts   # stat cards, charts, date range, automation
    ├── correspondence-permissions.spec.ts  # who may do what, cross-panel guards
    ├── correspondence-lifecycle.spec.ts # compose → register → refer → sign (opt-in)
    ├── correspondence-settings.spec.ts  # category/template/rule CRUD (opt-in)
    ├── admin-panel.spec.ts              # dashboard, users, processes, procurement chain
    ├── orghead-panel.spec.ts            # organisation tree, people, settings, scoping
    ├── unit-head-panel.spec.ts          # unit dashboard, stock, consumption, queues
    ├── storehead-vendor.spec.ts         # the vendor panel, end to end
    ├── orghead-user-roles.spec.ts       # role editor + org-head role-assignment boundaries
    ├── unit-head-user-roles.spec.ts     # unit-head role-assignment boundaries
    └── resilience.spec.ts               # unknown / malformed ids, stale sessions
```

## What the domain suites assert

Breadth comes from `navigation-smoke` (every sidebar route renders). The domain
suites add the arithmetic and the cross-view consistency that a smoke test
cannot see:

| Suite | Key invariants |
|---|---|
| `admin-master-data` | list count agrees with rendered cards; search reaches the URL and filters; edit forms arrive prefilled; delete asks first |
| `public-pages` | every anonymous route returns 200 with exactly one `<h1>` and real copy; the docs hub links every guide and no guide is a stub; registration rejects empty, malformed and duplicate input and can still create an account; a signed-in visitor is bounced off `/login` and `/register` |
| `accounting` | every journal entry balances (debit === credit); entry totals equal the sum of their lines; trial balance grand total balances and equals the sum of leaf accounts; quick ranges resolve to the **Jalali** month; non-finance units are denied |
| `inventory` | received = accepted + rejected per receipt line; consumption of N units leaves a −N movement; a unit with no stock shows the empty state instead of another unit's rows |
| `procurement` | every tender lists its offers; every receipt has line items; receipts and payment orders are 1:1; store-head counters match the rows below them |
| `budget` | each header figure equals the sum of the line cards to the rial; `remaining ≤ allocated − spent` per line with a non-negative implied commitment; the budget-lines summary and the finance dashboard report identical totals; utilisation stays within 0–100% |
| `correspondence-document` | the sheet, the info panel and the timeline all render for a real letter; «سری» letters hide their body; read-only statuses say so |
| `correspondence-inbox` | tab counts equal `getInbox` totals; every filter round-trips through the URL and resets together; the bulk bar appears only with a selection and demands a reason before cancelling |
| `correspondence-tasks` | the task centre groups by due date and refuses to reject without a reason; the bell badge equals `correspondenceNotification.count` and mark-all-read clears it |
| `correspondence-reports` | each stat card equals `correspondence.getStats`; the chart containers render; the automation dialog reports what it did |
| `correspondence-permissions` | an employee may reply but not edit/delete/refer; a store head is redirected out of `/orghead` and denied correspondence data |
| `admin-panel` | dashboard KPIs equal the API counts; every management card opens a page with a heading; user/roles/relations forms arrive populated and validate before writing; the procurement chain detail pages agree with their lists |
| `orghead-panel` | the head sees only their own organisation's units and members (a strict subset of what the admin sees, no foreign org in any row); the org chart draws every unit; the settings form is bound to the head's own org and refuses an empty name; the «نیازمند پرداخت» card equals the payment list equals the API `paymentOrderStatus:"draft"` count |
| `orghead-user-roles` | the edit-user form offers only a role and the head's own units — no organisation or scope field the backend would overwrite; the add-user form hides the fields the backend fills in; **and the authority model is enforced**: an org head has full control over their own organisation — they can create a head for it (API + the add-user form both succeed), add the head role to an existing member, and edit any member field — while the walls that matter still hold: they cannot create a head for *another* org, cannot hand out Manager/Admin, cannot pin a new user to a foreign org, and cannot edit a member outside their own org (each refusal is the backend's `You cant do this`, surfaced in Persian) |
| `unit-head-user-roles` | the unit head cannot create users at all, cannot grant a head role (OrgHead/UnitHead) even to a member of their own unit, and cannot manage a user outside their unit — the role matrix and tenant walls hold one level down |
| `unit-head-panel` | dashboard counters equal the queues they link to; `مجموع موجودی` equals the sum of the group subtotals and their sizes the item count; `میانگین هر رکورد` equals total ÷ records; inbound + outbound equals the movement count; a finance unit head sees none of the warehouse's stock; a finance head can open a payment order of their own organisation (not a false not-found) |
| `storehead-vendor` | dashboard KPIs equal the API; tender KPIs equal `tender.count`; a bid is only offered on an open tender; two stores share no catalogue rows or purchase requests |
| `resilience` | a deep link to an id that cannot exist renders the Persian not-found state with a way back in every panel — including a malformed, non-ObjectId id; the accounting detail routes are pinned as the exception; a tampered session token lands on a usable login form instead of a blank shell or a redirect loop |

## Conventions

- **Never `Promise.all` two API calls for different personas.** The backend
  shares one request context between overlapping calls (known issue 18), so the
  results are silently wrong. `await` them one after another.
- **Prefer role/label selectors** (`getByRole`, `getByLabel`) over CSS.
- **Put `test.fail()` inside the test body, never before `test(...)`.** Called
  outside a test, Playwright applies the annotation to the whole enclosing
  `describe`, so every neighbouring test is reported as "expected to fail, but
  passed" the moment it goes green.
- **Scope `a[href]` lookups to `:visible`.** The responsive nav renders a second,
  hidden copy of every sidebar link inside `<main>`, so a bare
  `main a[href="/admin/users"]` can resolve to an off-screen duplicate and fail
  with `unexpected value "hidden"`.
- **Never hard-code record ids** — fetch them from the API helpers so the suite
  survives reseeding.
- **Cross-check the UI against the API** where it matters (e.g. the pending list
  length must equal `pendingApprovalCount`); that is how the empty-queue bug was
  caught.
- **Use `waitForMainText`** before asserting on streamed server components;
  `loading.tsx` skeletons render an empty `<main>`.
- **Use `waitForStableMain`** on client-fetched pages (dashboards, the unit-head
  finance pages). They render KPI cards full of zeroes before the `useEffect`
  request resolves, so a naive read sees `0` where the real value is 319,600,000.
- **Use `expectHealthyPage`** at the end of a flow: it fails on uncaught
  exceptions, error boundaries, and fatal console errors.
- A new sidebar entry is crawled automatically — no test needs to be added for
  it, but its page must render real content.

## Known issues surfaced by this suite

1. `FormLabel`/`FormControl` pointed `htmlFor` at the wrapper `<div>`, so no form
   control had an accessible name (fixed: the id now lands on the control).
2. The command palette filtered on the route href only, so it was unsearchable
   by its Persian label (fixed).
3. Panel root links stayed highlighted on every child route (fixed).
4. **Fixed — backend errors speak Persian.** The backend throws English
   sentences (`throwError("Your password is incorrect!")`) and they used to
   reach the UI verbatim. `src/lib/action-errors.ts` now maps ~60 of them and
   collapses Lesan validator errors (`At path: set.x -- Expected…`) into
   «اطلاعات ارسالی معتبر نیست». The login and register forms route every
   failure through `resolveActionErrorMessage`; unmapped messages still show
   raw so a gap is visible rather than silent.
5. The location picker's longitude/latitude inputs and the role editor on
   `/orghead/users/add` used raw `<label>` + `<input>`/`<select>` without
   `htmlFor`/`id` (fixed — guarded by `specs/a11y-forms.spec.ts`).
6. The accounting search box had a placeholder but no accessible name
   (`AccountingFilters` never passed `ariaLabel`) — fixed.
7. The accounting "این ماه / ماه گذشته / امسال" quick ranges were computed with
   **Gregorian** month boundaries in an entirely Jalali product, so an entry on
   ۴ آبان fell outside "this month". Fixed: `monthBounds`/`startOfYearIso` now
   use `date-fns-jalali` (guarded by `specs/accounting.spec.ts`).
8. `tender.count` granted only Manager/Admin while `tender.gets` granted every
   role, so the store-head tender page rendered its KPI cards as 0 above two
   real rows. Fixed: `count` now uses the same roles **and** the same
   `tenderReadMatch` scope as `gets`.
9. `/storehead/tenders` passed `activeRoleId: ""` to every API call instead of
   reading the cookie — fixed (the backend rejects an empty role).
10. **Fixed — dialog labels are bound to their controls.** `SearchSelect`'s
    trigger showed only a placeholder, so assistive tech announced
    «انتخاب کنید…» for every select and the dialogs' hand-rolled `<label>`
    pointed at nothing. The trigger now takes its accessible name from `label`
    (falling back to the placeholder), the tender dialog / process scope fields /
    relation modal / step-approval panel bind their inputs with `id`+`htmlFor`,
    and `JalaliDatePicker` accepts `id`/`aria-label`. The only `<label>`
    elements left in `src/components` wrap their own checkbox, which associates
    implicitly.
11. **Fixed — the reports dashboard renders for every role that may see it.**
    `src/lib/lesan-action.ts` always sent `get: {}` when a caller passed no
    projection, and `correspondence.getStats` declares no `get` at all, so every
    call died with «At path: get -- Expected a value of type never». The helper
    now omits the key when the caller passes `undefined`, which the `getStats`
    action does. The page also gates on `canViewCorrespondenceReports` with an
    `AccessDenied` fallback instead of dumping a raw backend message.

    A system administrator belongs to no organization, so
    `resolveOrganizationId` returned nothing and the page dead-ended on
    «سازمانی برای نمایش گزارش یافت نشد.». It now lists the organizations and
    charts the chosen one (`?org=<id>`), keeping the choice through the date
    filters; `?org=` is only honoured for `Manager`/`Admin`, so a scoped role
    cannot point it at another tenant.
12. **Fixed — the organisation head can open the reports.** The seed now grants
    `canViewCorrespondenceReports` to `orghead.a@`, and a role without the
    feature gets the `AccessDenied` panel rather than a page of denied numbers
    (`correspondence-reports.spec.ts` covers both branches).
13. **Fixed — template preview renders.** `correspondenceTemplate.renderPreview`
    declared `values: optional(object({}))`, and an empty struct rejects every
    key («Expected a value of type `never`»), so the picker's
    `{ _id, values: { name: "…" } }` was always refused and the dialog showed
    «پیش‌نمایشی موجود نیست.». The field now accepts an open map (`any()`) and
    `renderPreviewFn` normalises it to `Record<string, string>`, ignoring
    non-scalar entries. Verified: `values: { name: "علی" }` →
    `{ subject: "موضوع علی", missing: [] }`; no values →
    `{ subject: "موضوع {{name}}", missing: ["name"] }`.
14. **Fixed — the store catalogue search works.** `stuff.gets` appended
    `{ $match: { $text: … } }` after the store-scope stage, and MongoDB only
    accepts `$text` in the first stage. On top of that the model declared
    `{ name: "text" }` while `stuff` has no `name` field — the display name lives
    on the embedded `ware` — so the index covered nothing. The `$text` stage is
    now unshifted to the front, the index covers `ware.{name,enName,brand,irc}`,
    `barcode` and `qrc`, and `stuff.count` honours the same scope and search
    (it used to count the whole catalogue for every role).
15. **Fixed — `/admin` is gated on the server, from the token.**
    `app/admin/layout.tsx` refuses to render `children` for a role outside
    `Manager`/`Admin`/`OrgHead`, so `/admin/users` no longer streams the user
    directory into a store head's HTML (the client `AuthGuard` then redirects to
    that role's own panel). The gate reads the roles from the **httpOnly session
    token**, not from `satek_roleName` — see issue 24. `user.gets` is also scoped
    by `userReadFilter`: `OrgHead` → its organization, `UnitHead` → its unit,
    everyone else → themselves.
16. **Fixed — the vendor dashboard counts instead of sampling.** `/storehead`
    used `gets(limit: 1).length` for «مناقصات باز» and «پیشنهادهای من», so the
    KPIs never exceeded ۱. `tender.count` and a new `tenderOffer.count` act
    (`back/src/tenderOffer/count/`) return real totals and the cards render
    `qty`.
17. **Fixed — the committed amount is rendered.** `budgetLine.remainingBudget`
    is persisted as `totalAllocated − totalEncumbered − totalSpent` (see
    `budgetLine/add`, `budgetEncumbrance/{add,release,convertToSpend}` and
    `paymentOrder/markPaid`), but `/unit-head/finance/budget-lines` fetched
    `totalEncumbered` and then dropped it, so a user reconciling the visible
    numbers saw a hole (۵٬۳۰۰٬۰۰۰ on `BUD-A-004`) with no explanation. Both the
    KPI row («مجموع تعهد») and every card («تعهد شده») now show it, and
    `budget.spec.ts` asserts the strict identity
    `allocated − committed − spent = remaining` per card and for the header.
18. **Still open — CRITICAL: concurrent requests share one context object.**
    The framework keeps the request context in a module-level singleton
    (`let context` in `@hemedani/lesan/0.2.4/src/context.ts`, exposed as
    `coreApp.contextFns.getContextModel()`), and `grantAccess`/`setUser` read
    the authenticated user from it. When two `POST /lesan` requests overlap, the
    second overwrites the first's `user` and `body`, so the first is then
    authorised against the *other* caller's identity and query.

    Measured with two personas (organisation head vs. system admin) firing
    `unit.gets` simultaneously, 25 rounds, ~50 % of rounds go wrong:

    ```
    round 1: head request failed — "Active role not found"
    round 2: head saw 7 foreign unit(s) — …بتا@سازمان بتا (all seven بتا units)
    round 4: head saw 7 foreign unit(s) — …بتا@سازمان بتا
    ```

    Round 2/4 is a **cross-tenant data leak**, not just an error: an
    organisation-scoped role receives the other organisation's units. The same
    mechanism can serve any request with another user's `activeRoleId`, so
    every permission check is only correct while requests are strictly
    sequential.

    Pinned by `test.fail()` in `orghead-panel.spec.ts` ("concurrent requests
    never borrow another tenant's session"). Because of this, **the suite never
    issues two Lesan calls for different personas concurrently** — see the note
    on `callAs` in `support/api.ts`. Fixing it needs a per-request context in
    the framework (e.g. `AsyncLocalStorage`); it cannot be corrected in
    `back/`.
19. **Fixed — every public page has its own title and description.** The 12
    anonymous routes used to inherit the layout's single `<title>ساتک</title>`,
    so tabs, bookmarks and search results were indistinguishable. Each now
    exports `metadata`, the 8 docs pages derive theirs from the help topic, and
    `public-pages.spec.ts` asserts the titles are unique instead of pinning the
    duplication.
20. **Fixed — the bulk toolbar matches the backend.** The inbox offered
    «بایگانی» to the organisation head while `assertFeatureScoped(actor, doc,
    "canArchiveCorrespondence")` (`back/src/correspondence/service.ts:2176`)
    refused every selected letter, so `bulkAction` returned
    `{"succeeded": [], "failed": [{"error": "You cant do this"}]}` and nothing was
    archived. Two changes: `permissionsFromUser` no longer treats `OrgHead` as a
    feature super-user (only `Manager`/`Admin` bypass features, matching the
    backend's `isScopeBypass`), and the seed now grants the correspondence
    features to the organisation head. Verified: `bulkAction` with
    `action: "archive"` returns `{ succeeded: [...], failed: [] }` and the letter
    persists as `Archived`.
21. **Fixed — missing records stay inside the app.** The accounting detail
    routes call Next's `notFound()`, and the app shipped no `not-found.tsx`, so a
    missing record rendered the framework's English
    «404 | This page could not be found.» with no `<main>`, no sidebar and no way
    back. Added `app/not-found.tsx` plus a boundary for every panel
    (`app/{admin,orghead,storehead,unit-head,requests,ordinary}/not-found.tsx`),
    all rendering one `NotFoundState` component, so the panel chrome survives and
    «بازگشت به داشبورد» is one click away.
22. **Fixed — «خواندن همه» clears every notification in one call.** The real
    cause was not the missing `projection` but the model:
    `correspondenceNotification.payload` was declared `optional(object({}))`, and
    an empty struct makes Lesan build the pure projection as `payload: {}`, which
    MongoDB rejects («An empty sub-projection is not a valid value») on every
    `findOneAndUpdate` — *after* the write had landed. Each click therefore
    marked exactly one row and returned an error (measured: unread
    14 → 13 → 12 → 11). Five other models carried the same declaration
    (`correspondence.details`, `correspondenceRouting.metadata`,
    `correspondenceRule.params`, `correspondenceLink.snapshot`,
    `purchasingRequest.details`); all six now use `optional(any())`. Verified:
    one call returns `{ updated: 15 }` and the unread count drops to 0.23. **Fixed — every document records `createdAt` / `updatedAt`.** Every list in
    the app sorts by `createdAt` («جدیدترین») and several show a «تاریخ ایجاد»
    column, but most `add` acts hand-write their validator instead of spreading
    `<model>_pure`. `createUpdateAt` declares
    `optional(defaulted(date(), () => new Date()))`, and superstruct only fires
    that default for fields the *act's* validator actually contains — so those
    documents were inserted with no timestamp at all. Measured before the fix:
    22/22 purchasing requests and 789 rows across 27 collections had none, which
    is why "newest first" silently degraded to insertion order and dates
    rendered «—» (the seed wrote timestamps by hand, hiding the gap).

    `back/utils/modelTimestamps.ts` now wraps `insertOne`/`insertMany`/`$set`
    updates for every model at the boundary in `back/mod.ts`, so no write path
    can skip them and an act that sets its own value keeps it. Existing rows
    were repaired from the ObjectId's embedded second by
    `ignore-scripts/_backfill_timestamps.js`.
24. **Fixed — the `/admin` gate no longer trusts a writable cookie.**
    `satek_roleName` is `httpOnly: false` on purpose (the UI switches the active
    role without a round-trip), which also makes it client-writable: setting it
    to `Admin` used to let a store head through the server gate in
    `app/admin/layout.tsx`. The layout now derives the role names from the
    httpOnly session token (`src/lib/token-roles.ts`, payload only — the backend
     verifies the signature on every data call), and uses the active-role cookie
     merely to pick which panel to send a denied visitor back to.
25. **Fixed — the organisation head now has full authority over its own
     organisation.** An OrgHead could not create a user carrying the `OrgHead`
     role for their own organisation (`addUser` died with `You cant do this`),
     and could not edit a member's `password` / `features` / ware allow-lists.
     Two backend guards over-reached:
     - `assertHeadAvailable` (`back/src/user/shared/assignRoles.ts`) treated the
       org's existing head as a conflict, so the head could never delegate the
       head role inside their own org. Since `canAssignRole` and
       `assertScopeResourceExists` already forbid an OrgHead from ever pointing
       at a foreign org/unit, and `roles[]` (not the single, `replace: true`
       `head` relation) is the source of access truth, the guard is now lifted
       for OrgHead actors.
     - `assertCanUpdateUser` (`back/src/user/shared/userManagement.ts`) blocked
       a fixed list of member fields for OrgHead; that list was removed.

     The tenant walls are unchanged and still enforced: OrgHead cannot grant
     Manager/Admin, cannot create a head for another organisation, cannot pin a
      new user to a foreign org, and cannot manage a member outside their own org.
      Covered end-to-end by `specs/orghead-user-roles.spec.ts` (the create-head
      and add-head-to-member cases are write-path and run under
      `E2E_ALLOW_MUTATIONS=1`).
26. **Fixed — the org head can read their own finance documents, and the
     «نیازمند پرداخت» card matches its list.** Two compounding bugs made the
     payment tab useless:
     - **Broken finance read scope.** `paymentOrderReadMatch` and
       `goodsReceiptReadMatch` (and `budgetEncumbrance/AllocationReadMatch`)
       scoped non-Manager callers by a **two-level** relation path —
       `purchasingRequest.organization._id` / `budgetLine.organization._id`.
       Lesan embeds a single relation as `{ pure fields + _id }` only, so that
       nested path is absent from the raw document and an **aggregation** `$match`
       (which does not resolve relations) returned **nothing**. An OrgHead saw
       zero payment orders and zero goods receipts for their own organisation
       (measured: orghead.b → 0 of 5). The matchers are now async and scope by
       the organisation's **parent ids** (`purchasingRequest._id` /
       `budgetLine._id`, resolvable one level deep), so the org head reads their
       own documents. Verified: orghead.b now reads 5 payment orders (1 draft)
       and 5 goods receipts; orghead.a reads 4 (all paid).
     - **Card ≠ list.** The card counted `stuffStatus:"received"` (5 for بتا)
       while the list intersected it with payment orders the head could not read
       (0) — so the number never matched the rows. Both the card and the list now
       key on `purchasingRequest`'s `paymentOrderStatus:"draft"` (a backend
       `$lookup` over the already org-scoped request list), so they agree by
       construction. Verified: بتا shows card 1 = one row («هویجوری», 2,650,000
       ریال with its send-to-finance action); آلفا shows 0 = empty state.

      Guarded by `specs/orghead-panel.spec.ts` ("«نیازمند پرداخت» card matches the
      list and the API"). `specs/procurement.spec.ts` no longer hard-codes the
      receipt count (it grew when a real request was added) and asserts the live
      1:1 receipts↔payment-orders invariant instead.
27. **Fixed — finance heads can open a payment order / goods receipt detail.**
     `/unit-head/finance/payment-orders/:id` rendered «صفحه مورد نظر یافت نشد»
     even for the head's own record. The single-document read check
     (`assertCanReadPaymentOrder` / `assertCanReadGoodsReceipt` /
     `assertCanReadBudgetAllocation`) read
     `doc.purchasingRequest.organization._id` from a `findOne` result — but Lesan
     embeds a relation as `{ pure fields + _id }` only, so that nested path is
     absent, the check saw a null organisation, and rejected every scoped caller
     (OrgHead and finance UnitHead alike). The asserts now resolve the
     organisation through the request's (or budget line's) one-level relation
     when the nested path is missing. Verified live: orghead.b reads the «هویجوری»
     order (as OrgHead and as its finance UnitHead); fin.a reads آلفا's orders
     (list + single). Guarded by
     `specs/unit-head-panel.spec.ts` ("a finance head opens a payment order of
     their own organisation").

     Separately, `NotFoundState`'s back control used `<Button render={<Link>}>`,
     which Base UI flags with a console error (a component acting as a button
     rendered as a non-`<button>`). It is now a real `<Link>` styled with
     `buttonVariants`, so it keeps link semantics (the resilience suite asserts
     `getByRole("link")`) and no longer logs the warning.
