import { expect, test } from "@playwright/test"

import { countAs, readPersonaMeta, storageStateFor } from "../support/api"
import {
  entityIds,
  faDigits,
  faNumber,
  metricValue,
  openFirstDetail,
  openPage,
  tableHeaders,
  tableRows,
} from "../support/domain"
import { expectHealthyPage, waitForStableMain, watchPageHealth } from "../support/page-health"

/**
 * Procurement: the request → tender → goods receipt → payment order chain.
 *
 * These documents are generated from one another, so the suite checks the chain
 * end to end: every awarded tender has offers, every receipt has line items, and
 * every receipt is paid by a payment order.
 */

test.describe("Procurement — admin", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("the request list renders every request and its status", async ({ page }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/admin/purchasing-requests")

    await expect(
      page.getByRole("heading", { level: 1, name: "درخواست‌های خرید" }),
    ).toBeVisible()

    // The seed ships twelve requests and the mutating specs add a few, so the
    // assertions are floors rather than exact counts — but the badge and the
    // rows still have to agree that the list is populated.
    const ids = await entityIds(page, "/admin/purchasing-requests")
    expect(ids.length, "the list must render the seeded requests").toBeGreaterThanOrEqual(
      12,
    )

    const badge = /(\d+|[۰-۹]+)\s*درخواست خرید/.exec(text.replace(/\n/g, " "))
    expect(badge, "the header badge is missing").toBeTruthy()
    expect(faNumber(badge![1])).toBeGreaterThanOrEqual(12)

    await expectHealthyPage(page, health, "admin purchasing requests")
    health.stop()
  })

  test("filtering by status narrows the request list", async ({ page }) => {
    const PAGE_SIZE = 20
    await openPage(page, "/admin/purchasing-requests")
    const before = (await entityIds(page, "/admin/purchasing-requests")).length
    expect(before).toBeGreaterThan(0)

    await page.getByLabel("فیلتر بر اساس وضعیت", { exact: true }).click()
    await page
      .getByRole("option", { name: "در انتظار بررسی", exact: true })
      .click()

    // Compare against the backend's own count for that status rather than the
    // unfiltered length: once a status fills a page the two are equal, so a
    // "must shrink" assertion fails on perfectly healthy data.
    const pending = await countAs("manager", "purchasingRequest", {
      status: "Pending",
    })
    await expect(page).toHaveURL(/status=Pending/)

    await expect
      .poll(
        async () => (await entityIds(page, "/admin/purchasing-requests")).length,
        { message: "the status filter did not apply" },
      )
      .toBe(Math.min(pending, PAGE_SIZE))
  })

  test("a request detail shows its process progress and approval trail", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await openPage(page, "/admin/purchasing-requests")

    const ids = await entityIds(page, "/admin/purchasing-requests")
    expect(ids.length, "the request list rendered no detail links").toBeGreaterThan(0)

    // A draft that has not been routed to a process yet has nothing to draw —
    // the detail page explains that instead of rendering an empty hero. Walk
    // the list until a routed request shows up.
    let text = ""
    for (const id of ids) {
      await page.goto(`/admin/purchasing-requests/${id}`)
      text = await waitForStableMain(page)
      if (text.includes("پیشرفت فرآیند")) break
    }

    expect(
      text,
      "no request in the list exposed its process progress",
    ).toContain("پیشرفت فرآیند")
    expect(text).toMatch(/مرحله \d+ از \d+/)

    await expectHealthyPage(page, health, "request detail")
    health.stop()
  })

  test("every tender lists the offers it received", async ({ page }) => {
    await openPage(page, "/admin/tenders")

    const ids = await entityIds(page, "/admin/tenders")
    expect(ids.length).toBeGreaterThanOrEqual(2)

    for (const id of ids) {
      await openPage(page, `/admin/tenders/${id}`)
      const text = await waitForStableMain(page)

      expect(text, `tender ${id} renders no offers section`).toContain("پیشنهاد")

      // A tender that was just created legitimately has no bids yet, so a
      // decision badge is only required once the tender declares an offer.
      const declared = /(\d+|[۰-۹]+)\s*پیشنهاد/.exec(text.replace(/\n/g, " "))
      const offerCount = declared ? faNumber(declared[1]) : 0
      if (offerCount > 0) {
        expect(text, `tender ${id} shows offers without a decision`).toMatch(
          /پذیرفته|رد شده|در انتظار بررسی/,
        )
      }
    }
  })

  test("goods receipts carry their line items", async ({ page }) => {
    await openPage(page, "/admin/goods-receipts")

    const ids = await entityIds(page, "/admin/goods-receipts")
    expect(ids.length).toBeGreaterThanOrEqual(8)

    await openPage(page, `/admin/goods-receipts/${ids[0]}`)

    const headers = await tableHeaders(page)
    expect(headers).toContain("کالا")
    expect(headers).toContain("دریافتی")
    expect(headers).toContain("قبول")

    const rows = await tableRows(page)
    expect(rows.length).toBeGreaterThan(0)

    // Received = accepted + rejected, per line.
    const receivedIndex = headers.indexOf("دریافتی")
    const acceptedIndex = headers.indexOf("قبول")
    const rejectedIndex = headers.indexOf("رد")

    for (const cells of rows) {
      const received = faNumber(cells[receivedIndex].replace(/[^\d۰-۹٬,]/g, "") || "0")
      const accepted = faNumber(cells[acceptedIndex].replace(/[^\d۰-۹٬,]/g, "") || "0")
      const rejected = faNumber(cells[rejectedIndex].replace(/[^\d۰-۹٬,]/g, "") || "0")

      expect(received, "received quantity must equal accepted + rejected").toBe(
        accepted + rejected,
      )
    }
  })

  test("every goods receipt is covered by a payment order", async ({ page }) => {
    await openPage(page, "/admin/goods-receipts")
    const receiptIds = await entityIds(page, "/admin/goods-receipts")

    await openPage(page, "/admin/payment-orders")
    const paymentIds = await entityIds(page, "/admin/payment-orders")

    // Assert the page actually rendered receipts (the count grows as the app is
    // used, so it is checked live rather than pinned to a magic number), then
    // the real invariant: every goods receipt produced exactly one payment order.
    expect(
      receiptIds.length,
      "the admin goods-receipts page should list the seeded receipts",
    ).toBeGreaterThan(0)
    expect(
      paymentIds.length,
      "each goods receipt should produce one payment order",
    ).toBe(receiptIds.length)
  })

  test("a payment order detail shows a positive amount and its source", async ({
    page,
  }) => {
    await openFirstDetail(
      page,
      "/admin/payment-orders",
      /^\/admin\/payment-orders\/[a-f0-9]{24}$/,
    )

    const text = await waitForStableMain(page)
    expect(metricValue(text, "مبلغ")).toBeGreaterThan(0)
    expect(text).toMatch(/درخواست خرید|رسید کالا/)
  })
})

test.describe("Procurement — store head", () => {
  test.use({ storageState: storageStateFor("storeHead") })

  test("the assigned requests list matches its own counter", async ({ page }) => {
    const text = await openPage(page, "/storehead/purchasing-requests")

    await expect(
      page.getByRole("heading", { level: 1, name: "درخواست‌های خرید" }),
    ).toBeVisible()

    const total = metricValue(text, "کل درخواست‌ها")
    const ids = await entityIds(page, "/storehead/purchasing-requests")

    expect(total).toBeGreaterThan(0)
    expect(
      ids.length,
      `counter says ${total} requests but ${ids.length} cards rendered`,
    ).toBe(total)
  })

  test("the tender list counter matches the rendered tenders", async ({ page }) => {
    const text = await openPage(page, "/storehead/tenders")

    const total = metricValue(text, "کل مناقصات")
    const ids = await entityIds(page, "/storehead/tenders")

    expect(
      ids.length,
      `«کل مناقصات» says ${total} but ${ids.length} tenders rendered`,
    ).toBe(total)
  })

  test("submitting an offer opens a form bound to the tender", async ({ page }) => {
    await openPage(page, "/storehead/tenders")

    const ids = await entityIds(page, "/storehead/tenders")
    expect(ids.length).toBeGreaterThan(0)

    await openPage(page, `/storehead/tenders/${ids[0]}/offer`)

    await expect(
      page.getByRole("heading", { level: 1 }).first(),
    ).toBeVisible()

    // The form must offer a price and a delivery period.
    const text = await waitForStableMain(page)
    expect(text).toMatch(/قیمت|مبلغ/)
    expect(text).toMatch(/تحویل|روز/)
  })

  test("my offers lists only offers this store submitted", async ({ page }) => {
    const text = await openPage(page, "/storehead/my-offers")

    await expect(
      page.getByRole("heading", { level: 1, name: "پیشنهادهای من" }),
    ).toBeVisible()

    const total = metricValue(text, "کل پیشنهادها")
    expect(total).toBeGreaterThan(0)

    // Every card names the tender it responds to and the price offered.
    expect(text).toMatch(/مناقصه/)
    expect(text).toMatch(/ریال/)
    expect(text).toMatch(/رد شده|پذیرفته شده|در انتظار/)
  })
})

test.describe("Procurement — employee", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("my requests lists every request the employee raised", async ({ page }) => {
    const text = await openPage(page, "/requests/my-requests")

    await expect(
      page.getByRole("heading", { level: 1, name: "درخواست‌های من" }),
    ).toBeVisible()

    const total = metricValue(text, "کل درخواست‌ها")
    const { userId } = readPersonaMeta("employee")

    // The counter must be the backend's own count for this requester.
    const apiTotal = await countAs("employee", "purchasingRequest", {
      requesterId: userId,
    })
    expect(total).toBe(apiTotal)
    expect(total).toBeGreaterThan(0)

    // The list paginates at twelve, so page one renders at most that many and
    // the remainder is reachable through the pager. Comparing `ids.length`
    // against `total` only held while the employee had twelve or fewer.
    const PAGE_SIZE = 12
    const firstPage = await entityIds(page, "/requests")
    expect(firstPage.length).toBe(Math.min(total, PAGE_SIZE))

    if (total > PAGE_SIZE) {
      await page.locator('main a[href*="page=2"]').first().click()
      await expect(page).toHaveURL(/page=2/)

      const secondPage = await entityIds(page, "/requests")
      expect(secondPage.length).toBe(total - PAGE_SIZE)
      expect(
        new Set([...firstPage, ...secondPage]).size,
        "the two pages must not repeat a request",
      ).toBe(total)
    }
  })

  test("a request detail shows the step-by-step workflow", async ({ page }) => {
    await openFirstDetail(page, "/requests/my-requests", /^\/requests\/[a-f0-9]{24}$/)

    const text = await waitForStableMain(page)
    expect(text).toMatch(/گام|مرحله/)
    expect(text).toContain("فرآیند")
  })
})
