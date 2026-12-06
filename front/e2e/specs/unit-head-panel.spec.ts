import { expect, test, type Page } from "@playwright/test"

import {
  activeRoleIdFor,
  callAs,
  countAs,
  createPersonaSession,
  storageStateFor,
} from "../support/api"
import { faNumber, metricValue, openPage } from "../support/domain"
import {
  expectHealthyPage,
  waitForStableMain,
  watchPageHealth,
} from "../support/page-health"

/**
 * The unit-head panel: the day-to-day screen of a warehouse or finance unit.
 *
 * Three things are worth pinning here, and none of them are visible from a
 * "the page renders" smoke test:
 *
 *   1. **Arithmetic.** The header counters are derived from the same rows the
 *      page lists. `مجموع موجودی` must equal the sum of the group subtotals,
 *      and `میانگین هر رکورد` must equal total ÷ records.
 *   2. **Cross-page agreement.** The dashboard's counters are the same queries
 *      as the list pages they link to. A drifted counter sends people to an
 *      empty queue or hides work.
 *   3. **Unit scoping.** Two unit heads (a warehouse and a finance unit) must
 *      see disjoint stock. The finance unit owns no stock, so its pages must
 *      show the empty state rather than the warehouse's items.
 */

const WAREHOUSE_HOME = "/unit-head"

/**
 * The numeric value rendered inside the `NavCard` that points at `href`.
 *
 * `NavCard` prints the title, an optional description, the value, then the
 * footer. Titles and descriptions are prose, so the first digit group in the
 * card is the counter. Reading it through the card's own link keeps the
 * assertion independent of how the dashboard is laid out.
 */
async function navCardValue(page: Page, href: string): Promise<number> {
  // The page header also links to the request list ("مدیریت درخواست‌ها"), so a
  // bare `a[href=…]` matches the header button first. The cards all live in the
  // «دسترسی سریع» block.
  const card = page
    .getByRole("region", { name: "دسترسی سریع" })
    .locator(`a[href="${href}"]`)
    .first()
  await expect(card, `dashboard has no card linking to ${href}`).toBeVisible()

  const text = (await card.innerText()).replace(/\s+/g, " ")
  const match = /[۰-۹\d][۰-۹\d٬,]*/.exec(text)

  expect(match, `card ${href} rendered no numeric counter: "${text}"`).toBeTruthy()
  return faNumber(match?.[0] ?? "")
}

/** Every `مجموع: N عدد` group subtotal on the inventory page. */
function groupSubtotals(text: string): number[] {
  return [...text.matchAll(/مجموع:\s*([۰-۹\d][۰-۹\d٬,]*)\s*عدد/g)].map((match) =>
    faNumber(match[1]),
  )
}

/** Every `N کالا` group heading on the inventory page. */
function groupSizes(text: string): number[] {
  return [...text.matchAll(/([۰-۹\d]+)\s*کالا/g)].map((match) => faNumber(match[1]))
}

interface ConsumptionRecord {
  _id?: string
  quantity?: number
}

test.describe("Unit head — dashboard", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the dashboard counters agree with the pages they link to", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await openPage(page, WAREHOUSE_HOME)

    await expect(
      page.getByRole("heading", { level: 1, name: /داشبورد/ }),
    ).toBeVisible()

    const quickAccess = page.getByRole("region", { name: "دسترسی سریع" })
    await expect(quickAccess).toBeVisible()

    // Every card in the quick-access block must lead somewhere inside the
    // panel — a card pointing at a 404 is worse than no card.
    const hrefs = await quickAccess
      .locator("a[href]")
      .evaluateAll((anchors) =>
        anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
      )

    for (const href of hrefs) {
      expect(href, "quick-access card without a destination").toMatch(/^\/unit-head/)
    }

    const dashboardAll = await navCardValue(page, "/unit-head/requests")
    const dashboardDrafts = await navCardValue(page, "/unit-head/requests/drafts")
    const dashboardPending = await navCardValue(page, "/unit-head/requests/pending")
    const dashboardReceipts = await navCardValue(page, "/unit-head/goods-receipt")

    // --- all requests
    const requestsText = await openPage(page, "/unit-head/requests")
    expect(
      metricValue(requestsText, "کل درخواست‌ها"),
      "dashboard «همه درخواست‌ها» must equal the request list total",
    ).toBe(dashboardAll)

    // --- drafts
    await openPage(page, "/unit-head/requests/drafts")
    const draftsText = await waitForStableMain(page)
    if (dashboardDrafts === 0) {
      expect(draftsText).toContain("پیش‌نویسی یافت نشد")
    } else {
      expect(draftsText).not.toContain("پیش‌نویسی یافت نشد")
    }

    // --- pending approvals
    await openPage(page, "/unit-head/requests/pending")
    const pendingText = await waitForStableMain(page)
    if (dashboardPending === 0) {
      expect(pendingText).toContain("درخواستی برای تایید وجود ندارد")
    } else {
      expect(pendingText).not.toContain("درخواستی برای تایید وجود ندارد")
    }

    // --- goods receipts
    const receiptText = await openPage(page, "/unit-head/goods-receipt")
    expect(
      metricValue(receiptText, "کالاهای در انتظار تحویل"),
      "dashboard «تحویل کالا» must equal the receipt queue total",
    ).toBe(dashboardReceipts)

    // The request queue is unit-scoped: this fixture has no requests at all,
    // so every request counter must be zero rather than a system-wide total.
    expect(dashboardAll, "the warehouse fixture owns no purchase requests").toBe(0)

    await expectHealthyPage(page, health, "unit-head dashboard")
    health.stop()
  })
})

test.describe("Unit head — inventory", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the stock summary equals the sum of its groups", async ({ page }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/unit-head/inventory")

    await expect(
      page.getByRole("heading", { level: 1, name: "موجودی انبار" }),
    ).toBeVisible()

    const inventory = await callAs<{
      centralWarehouse?: { items?: { quantity?: number }[] }
      unitWarehouses?: { items?: { quantity?: number }[] }
    }>("unitHeadWarehouse", {
      service: "main",
      model: "inventory",
      act: "getWarehouseInventory",
      details: {
        set: {
          page: 1,
          limit: 100,
          activeRoleId: activeRoleIdFor("unitHeadWarehouse"),
        },
        get: { _id: 1, quantity: 1 },
      },
    })

    expect(inventory.success, "getWarehouseInventory must succeed").toBe(true)

    const body = inventory.body as {
      centralWarehouse?: { items?: { quantity?: number }[] }
      unitWarehouses?: { items?: { quantity?: number }[] }
    }

    const items = [
      ...(body.centralWarehouse?.items ?? []),
      ...(body.unitWarehouses?.items ?? []),
    ]
    const expectedQty = items.reduce(
      (total, item) => total + (item.quantity ?? 0),
      0,
    )

    expect(items.length, "the fixture must hold stock for this warehouse").toBeGreaterThan(
      0,
    )

    expect(
      metricValue(text, "کل اقلام موجودی"),
      "«کل اقلام موجودی» must equal the number of stock rows",
    ).toBe(items.length)

    expect(
      metricValue(text, "مجموع موجودی"),
      "«مجموع موجودی» must equal the sum of the row quantities",
    ).toBe(expectedQty)

    // The page groups rows by owning unit and prints a subtotal per group. The
    // grand total is only trustworthy if those subtotals add up to it.
    const subtotals = groupSubtotals(text)
    expect(subtotals.length, "the list should render group subtotals").toBeGreaterThan(
      0,
    )
    expect(
      subtotals.reduce((total, value) => total + value, 0),
      "group subtotals must sum to «مجموع موجودی»",
    ).toBe(metricValue(text, "مجموع موجودی"))

    // ...and the group sizes must add up to the item count.
    const sizes = groupSizes(text)
    expect(
      sizes.reduce((total, value) => total + value, 0),
      "group sizes must sum to «کل اقلام موجودی»",
    ).toBe(items.length)

    await expectHealthyPage(page, health, "unit-head inventory")
    health.stop()
  })

  test("a finance unit head sees no warehouse stock", async ({ page }) => {
    // The mirror image of the previous test: `unitHeadFinance` is a UnitHead
    // too, but its unit owns no stock. If the inventory query ever falls back
    // to "all inventory" these two tests cannot both pass.
    await page.context().clearCookies()
    const session = await createPersonaSession("unitHeadFinance")
    await page.context().addCookies(session.cookies)

    const inventoryText = await openPage(page, "/unit-head/inventory")
    expect(inventoryText).toContain("موجودی‌ای یافت نشد")
    expect(inventoryText, "another unit's stock leaked into this view").not.toContain(
      "کیت TSH",
    )

    const consumptionText = await openPage(page, "/unit-head/consumption")
    expect(metricValue(consumptionText, "کل رکوردهای مصرف")).toBe(0)
    expect(metricValue(consumptionText, "مجموع مصرف")).toBe(0)
    expect(consumptionText).toContain("هنوز مصرفی ثبت نشده است")
  })
})

test.describe("Unit head — consumption", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the consumption totals match the records and the average", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/unit-head/consumption")

    await expect(
      page.getByRole("heading", { level: 1, name: "مصرف کالا" }),
    ).toBeVisible()

    const [records, totalRecords] = await Promise.all([
      callAs<ConsumptionRecord[]>("unitHeadWarehouse", {
        service: "main",
        model: "consumption",
        act: "gets",
        details: {
          set: { page: 1, limit: 100, activeRoleId: activeRoleIdFor("unitHeadWarehouse") },
          get: { _id: 1, quantity: 1 },
        },
      }),
      countAs("unitHeadWarehouse", "consumption"),
    ])

    expect(records.success, "consumption.gets must succeed").toBe(true)

    const rows = Array.isArray(records.body) ? records.body : []
    const totalQuantity = rows.reduce(
      (total, row) => total + (row.quantity ?? 0),
      0,
    )

    expect(
      metricValue(text, "کل رکوردهای مصرف"),
      "«کل رکوردهای مصرف» must equal consumption.count",
    ).toBe(totalRecords)

    expect(
      metricValue(text, "مجموع مصرف"),
      "«مجموع مصرف» must equal the sum of the record quantities",
    ).toBe(totalQuantity)

    // The average is derived, so a wrong divisor or a rounded-off sum shows up
    // here and nowhere else.
    const expectedAverage =
      totalRecords > 0 ? Math.round(totalQuantity / totalRecords) : 0
    expect(
      metricValue(text, "میانگین هر رکورد"),
      "«میانگین هر رکورد» must equal مجموع ÷ تعداد",
    ).toBe(expectedAverage)

    await expectHealthyPage(page, health, "unit-head consumption")
    health.stop()
  })
})

test.describe("Unit head — stock movements", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("inbound plus outbound accounts for every movement", async ({ page }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/unit-head/stock-movements")

    await expect(
      page.getByRole("heading", { level: 1, name: "گردش کالا" }),
    ).toBeVisible()

    const total = metricValue(text, "کل گردش‌ها")
    const incoming = metricValue(text, "ورود")
    const outgoing = metricValue(text, "خروج")

    expect(total, "the fixture must hold at least one movement").toBeGreaterThan(0)

    // Every movement is either an inflow or an outflow — the two buckets must
    // partition the list exactly.
    expect(
      incoming + outgoing,
      "ورود + خروج must equal کل گردش‌ها",
    ).toBe(total)

    // Each movement is rendered as a card linking to its detail page.
    const cards = await page.evaluate(() => {
      const ids = new Set<string>()
      document
        .querySelectorAll('main a[href^="/unit-head/stock-movements/"]')
        .forEach((anchor) => {
          const match = /^\/unit-head\/stock-movements\/([a-f0-9]{24})$/.exec(
            anchor.getAttribute("href") ?? "",
          )
          if (match) ids.add(match[1])
        })
      return ids.size
    })

    expect(cards, "the list should render one card per movement").toBe(total)

    await expectHealthyPage(page, health, "unit-head stock movements")
    health.stop()
  })
})

test.describe("Unit head — request queues", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("each queue renders its own empty state", async ({ page }) => {
    const all = await openPage(page, "/unit-head/requests")
    expect(all).toContain("درخواستی یافت نشد")

    const drafts = await openPage(page, "/unit-head/requests/drafts")
    expect(drafts).toContain("پیش‌نویسی یافت نشد")
    expect(drafts).not.toContain("درخواستی برای تایید وجود ندارد")

    const pending = await openPage(page, "/unit-head/requests/pending")
    expect(pending).toContain("درخواستی برای تایید وجود ندارد")
    expect(pending).not.toContain("پیش‌نویسی یافت نشد")

    const receipts = await openPage(page, "/unit-head/goods-receipt")
    expect(receipts).toContain("کالایی برای تحویل نیست")
  })

  test("the request list offers the same status filters the admin has", async ({
    page,
  }) => {
    await openPage(page, "/unit-head/requests")

    // The filter bar is the only way to reach a queue that has rows once the
    // lists fill up; a missing option silently hides those requests.
    for (const label of ["همه وضعیت‌ها", "همه فرآیندها"]) {
      await expect(
        page.getByText(label, { exact: true }).first(),
        `filter «${label}» is missing`,
      ).toBeVisible()
    }

    await expect(page.getByPlaceholder("جستجو در درخواست‌ها…")).toBeVisible()
  })
})

test.describe("Unit head — finance payment orders", () => {
  test.use({ storageState: storageStateFor("unitHeadFinance") })

  /**
   * A finance unit head must be able to open a payment order that belongs to
   * their own organisation.
   *
   * Regression guard: `paymentOrder.get` scoped its single-document check by the
   * two-level `purchasingRequest.organization._id` path. Lesan embeds a single
   * relation as `{ pure fields + _id }` only, so that nested path is absent from
   * the raw document — `assertCanReadPaymentOrder` read a null organisation and
   * rejected EVERY scoped caller. The detail page fell through to
   * «صفحه مورد نظر یافت نشد» even for the head's own record. The assert now
   * resolves the organisation through the request's one-level relation.
   */
  test("a finance head opens a payment order of their own organisation", async ({
    page,
  }) => {
    const result = await callAs<{ _id: string }[]>("unitHeadFinance", {
      service: "main",
      model: "paymentOrder",
      act: "gets",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("unitHeadFinance"),
          page: 1,
          limit: 10,
        },
        get: { _id: 1 },
      },
    })
    const orders = (result.body as { _id: string }[]) ?? []

    expect(
      result.success,
      "the finance head must be able to read their own payment orders",
    ).toBe(true)
    expect(
      orders.length,
      "the fixture must seed a payment order for the finance unit",
    ).toBeGreaterThan(0)

    const health = watchPageHealth(page)
    await openPage(page, `/unit-head/finance/payment-orders/${orders[0]._id}`)

    const text = await waitForStableMain(page)
    expect(
      text,
      "the payment order detail must not fall through to the not-found page",
    ).not.toContain("صفحه مورد نظر یافت نشد")
    await expect(page.getByText("بازگشت به دستورات پرداخت")).toBeVisible()
    await expect(page.getByText("مبلغ", { exact: true }).first()).toBeVisible()

    await expectHealthyPage(page, health, "unit-head finance payment order detail")
    health.stop()
  })
})
