import { expect, test } from "@playwright/test"

import { TOKEN_COOKIE } from "../../src/lib/session-cookies"
import { storageStateFor } from "../support/api"
import {
  expectHealthyPage,
  resetHealth,
  waitForMainText,
  watchPageHealth,
} from "../support/page-health"

/**
 * Deep links are the least-tested surface in the app: every list page is crawled
 * by `navigation-smoke`, but the detail pages behind them are only reached by
 * clicking a real row. This suite drives them directly with ids that cannot
 * exist, which is exactly what happens when a user keeps a bookmark or an old
 * e-mail link after the record is deleted — or when someone edits the id in the
 * address bar.
 *
 * The contract is the same everywhere: a missing record must render an in-app,
 * Persian, recoverable state. Never a stack trace, never a blank shell, never
 * the framework's English 404.
 */

/** A well-formed ObjectId that no fixture uses. */
const MISSING_ID = "0123456789abcdef01234567"

/**
 * Not an ObjectId at all. Every `_id` is cast before it reaches Mongo, so this
 * is the classic source of an unhandled `CastError` — the value that turns a
 * typo in the URL into a 500.
 */
const MALFORMED_ID = "not-an-object-id"

interface DetailRoute {
  /** List route the detail page belongs to. */
  base: string
  /** Title rendered by `ErrorState` when the record is missing. */
  title: string
  /** Label of the control that leads back to the list. */
  back: string
}

const ADMIN_ROUTES: DetailRoute[] = [
  { base: "/admin/users", title: "کاربر مورد نظر یافت نشد", back: "بازگشت به کاربران" },
  { base: "/admin/units", title: "واحد مورد نظر یافت نشد", back: "بازگشت به واحدها" },
  { base: "/admin/processes", title: "فرآیند مورد نظر یافت نشد", back: "بازگشت به فرآیندها" },
  { base: "/admin/tenders", title: "مناقصه یافت نشد", back: "بازگشت به مناقصات" },
  { base: "/admin/stuff", title: "موجودی یافت نشد", back: "بازگشت به موجودی فروشگاه‌ها" },
  { base: "/admin/wares", title: "کالا یافت نشد", back: "بازگشت به کالاها" },
  {
    base: "/admin/budget-lines",
    title: "ردیف بودجه یافت نشد",
    back: "بازگشت به ردیف‌های بودجه",
  },
  { base: "/admin/organizations", title: "سازمان مورد نظر یافت نشد", back: "بازگشت به سازمان‌ها" },
]

const ORG_HEAD_ROUTES: DetailRoute[] = [
  { base: "/orghead/units", title: "واحد مورد نظر یافت نشد", back: "بازگشت به لیست" },
  { base: "/orghead/users", title: "کاربر مورد نظر یافت نشد", back: "بازگشت به لیست" },
  { base: "/orghead/processes", title: "فرآیند مورد نظر یافت نشد", back: "بازگشت به لیست" },
]

const STORE_HEAD_ROUTES: DetailRoute[] = [
  { base: "/storehead/stuff", title: "کالا یافت نشد", back: "بازگشت به لیست کالاها" },
  {
    base: "/storehead/purchasing-requests",
    title: "درخواست خرید یافت نشد",
    back: "بازگشت به لیست",
  },
]

/**
 * Asserts one detail route rejects `id` gracefully: the Persian not-found title
 * is on screen, the list is one click away, and nothing crashed.
 */
async function expectMissingRecord(
  page: import("@playwright/test").Page,
  health: ReturnType<typeof watchPageHealth>,
  route: DetailRoute,
  id: string,
): Promise<void> {
  const where = `${route.base}/${id}`
  resetHealth(health)

  await page.goto(where)
  const text = await waitForMainText(page)

  expect(text, `${where}: expected «${route.title}»`).toContain(route.title)

  // The back control is not uniform: most pages render a `<Link>`, but
  // `/storehead/stuff` renders a `<Button onClick={router.push}>` with no href.
  // Accept either, scoped to `<main>` and matched exactly so the shorter
  // «بازگشت به لیست» label cannot satisfy the longer «… لیست کالاها» one.
  const main = page.getByRole("main")
  const back = main
    .getByRole("link", { name: route.back, exact: true })
    .or(main.getByRole("button", { name: route.back, exact: true }))

  await expect(
    back.first(),
    `${where}: the not-found state offers no way back to the list`,
  ).toBeVisible()
  await expectHealthyPage(page, health, where)
}

test.describe("Resilience — unknown record ids", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("every admin detail page shows a Persian not-found state with a way back", async ({
    page,
  }) => {
    const health = watchPageHealth(page)

    for (const route of ADMIN_ROUTES) {
      await expectMissingRecord(page, health, route, MISSING_ID)
    }

    health.stop()
  })

  test("a malformed id is treated as a missing record, not a server error", async ({
    page,
  }) => {
    // A representative slice: one route per id-resolution style. Running the
    // whole table would only re-prove the same shared `ErrorState` branch.
    const sample = ["/admin/users", "/admin/units", "/admin/budget-lines", "/admin/organizations"]
    const health = watchPageHealth(page)

    for (const route of ADMIN_ROUTES.filter((entry) => sample.includes(entry.base))) {
      await expectMissingRecord(page, health, route, MALFORMED_ID)
    }

    health.stop()
  })
})

test.describe("Resilience — unknown ids in the scoped panels", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the organisation head gets the same not-found state", async ({ page }) => {
    const health = watchPageHealth(page)

    for (const route of ORG_HEAD_ROUTES) {
      await expectMissingRecord(page, health, route, MISSING_ID)
    }

    health.stop()
  })
})

test.describe("Resilience — unknown ids in the store panel", () => {
  test.use({ storageState: storageStateFor("storeHead") })

  test("the store head gets the same not-found state", async ({ page }) => {
    const health = watchPageHealth(page)

    for (const route of STORE_HEAD_ROUTES) {
      await expectMissingRecord(page, health, route, MISSING_ID)
      await expectMissingRecord(page, health, route, MALFORMED_ID)
    }

    health.stop()
  })
})

test.describe("Resilience — accounting details", () => {
  test.use({ storageState: storageStateFor("manager") })

  // The accounting area is the only one that answers with Next's `notFound()`
  // (the journal-entry detail) or has no detail route at all (periods, accounts
  // and cost-centres are edited under `/edit`). Both paths must land on the
  // Persian in-app 404 — `app/admin/not-found.tsx` inside the panel shell — not
  // on the framework's English «404 | This page could not be found.».
  test("a missing journal entry or accounting record renders the in-app state", async ({
    page,
  }) => {
    const health = watchPageHealth(page)

    for (const base of [
      "/admin/accounting/journal-entries",
      "/admin/accounting/periods",
      "/admin/accounting/accounts",
      "/admin/accounting/cost-centers",
    ]) {
      resetHealth(health)
      await page.goto(`${base}/${MISSING_ID}`)

      const main = page.getByRole("main")
      await expect(
        main,
        `${base}: the accounting detail fell through to the framework 404`,
      ).toContainText("یافت نشد")

      // The back control differs by boundary: a `notFound()` raised inside the
      // panel keeps the shell («بازگشت به داشبورد»), while an address with no
      // route at all is handled by the root boundary («بازگشت به صفحه اصلی»).
      await expect(
        main.getByRole("link", { name: /بازگشت به/ }),
        `${base}: the not-found state has no way back`,
      ).toBeVisible()

      await expectHealthyPage(page, health, base)
    }

    health.stop()
  })
})

test.describe("Resilience — a stale session", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  // `src/middleware.ts` only checks that the cookie *exists*, so a tampered or
  // expired token passes the middleware and is rejected deeper in. The user must
  // still land on a usable login form — not a blank shell, not a redirect loop.
  // (The first such request loses the `?redirect=` return path because the app
  // clears the dead cookie on the way out; a refresh restores it.)
  test("a tampered token is sent back to the login form", async ({ page, context }) => {
    await context.addCookies([
      { name: TOKEN_COOKIE, value: "garbage.token.value", domain: "localhost", path: "/" },
    ])

    await page.goto("/admin/users")

    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByLabel("ایمیل یا شماره موبایل", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "ورود به سامانه" })).toBeVisible()

    // No loop: a reload settles on the same form.
    await page.reload()
    await expect(page).toHaveURL(/\/login/)
    // Under load the dev server can briefly leave a second copy of the form in
    // the DOM, which makes the label ambiguous; the visible instance is what
    // matters to the user.
    await expect(
      page.getByLabel("رمز عبور", { exact: true }).first(),
    ).toBeVisible()
  })
})

test.describe("Resilience — unknown addresses", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  // `app/not-found.tsx` is the only thing standing between a mistyped URL and
  // the framework's English default page, which renders no `<main>`, no brand
  // and no way back.
  test("a mistyped address renders the Persian 404 with a way home", async ({
    page,
  }) => {
    const health = watchPageHealth(page)

    await page.goto("/this-page-does-not-exist")

    const main = page.getByRole("main")
    await expect(main).toContainText("یافت نشد")
    await expect(
      main.getByRole("link", { name: "بازگشت به صفحه اصلی" }),
    ).toBeVisible()

    await expectHealthyPage(page, health, "unknown address")
    health.stop()
  })
})
