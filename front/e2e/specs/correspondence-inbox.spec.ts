import { expect, test } from "@playwright/test"

import { storageStateFor } from "../support/api"
import { faDigits } from "../support/domain"
import { inboxTotal } from "../support/correspondence"
import { expectHealthyPage, waitForMainText, watchPageHealth } from "../support/page-health"

test.describe("Correspondence inbox — tabs and pagination", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("each tab reports the API total and drives the URL filter", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const tabs = [
      { label: "همه", filter: "all" as const, query: null },
      { label: "خوانده‌نشده", filter: "unread" as const, query: "unread" },
      { label: "دارای تأخیر", filter: "overdue" as const, query: "overdue" },
      { label: "در انتظار امضا", filter: "pendingSignature" as const, query: "pendingSignature" },
      { label: "پیش‌نویس‌ها", filter: "drafts" as const, query: "drafts" },
    ]

    for (const tab of tabs) {
      const total = await inboxTotal("orgHead", tab.filter)
      expect(total, `${tab.label}: getInbox total`).toBeGreaterThanOrEqual(0)

      const control = page.getByRole("tab", { name: new RegExp(`^${tab.label}`) })
      await expect(control).toContainText(faDigits(total))
    }

    // The tablist is labelled so screen readers (and these tests) can find it.
    await expect(
      page.getByRole("tablist", { name: "فیلترهای صندوق ورودی" }),
    ).toBeVisible()

    await page.getByRole("tab", { name: /^خوانده‌نشده/ }).click()
    await expect(page).toHaveURL(/filter=unread/)

    await page.getByRole("tab", { name: /^همه/ }).click()
    await expect(page).not.toHaveURL(/filter=/)

    await expectHealthyPage(page, health, "inbox tabs")
    health.stop()
  })

  test("pagination walks the inbox twelve letters at a time", async ({ page }) => {
    const health = watchPageHealth(page)
    const total = await inboxTotal("orgHead", "all")
    test.skip(total <= 12, `only ${total} letters — no second page to walk`)

    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const pageSize = 12
    const totalPages = Math.ceil(total / pageSize)
    // The pagination counter renders Latin digits ("صفحه 1 از 2").
    await expect(
      page.getByText(`صفحه ${1} از ${totalPages}`),
    ).toBeVisible()

    const firstPageIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll("main a[href]"))
        .map((anchor) => anchor.getAttribute("href") ?? "")
        .filter((href) => /\/correspondence\/[a-f0-9]{24}$/.test(href)),
    )
    expect(firstPageIds.length, "first page should be full").toBe(pageSize)

    await page.getByRole("link", { name: /بعدی/ }).click()
    await expect(page).toHaveURL(/page=2/)
    await waitForMainText(page)

    const secondPageIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll("main a[href]"))
        .map((anchor) => anchor.getAttribute("href") ?? "")
        .filter((href) => /\/correspondence\/[a-f0-9]{24}$/.test(href)),
    )
    expect(
      secondPageIds.some((href) => firstPageIds.includes(href)),
      "page 2 must not repeat page 1",
    ).toBe(false)

    await page.getByRole("link", { name: /قبلی/ }).click()
    await expect(page).not.toHaveURL(/page=2/)

    await expectHealthyPage(page, health, "inbox pagination")
    health.stop()
  })
})

test.describe("Correspondence outbox — filters", () => {
  // The outbox/drafts routes only exist inside the requests panel, which the
  // Employee role owns (Manager and OrgHead are redirected to their own panel).
  test.use({ storageState: storageStateFor("employee") })

  test("status, direction, type and priority filters reach the URL and reset together", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/requests/correspondence/outbox")
    await waitForMainText(page)

    const filters = [
      { aria: "فیلتر وضعیت", option: "پیش‌نویس", param: "status=Draft" },
      { aria: "فیلتر جهت", option: "خروجی", param: "direction=outgoing" },
      { aria: "فیلتر نوع", option: "نامه", param: "type=letter" },
      { aria: "فیلتر اولویت", option: "عادی", param: "priority=Normal" },
    ]

    for (const filter of filters) {
      // `FilterSelect` labels its trigger through `aria-label`, not its text.
      await page.getByLabel(filter.aria).click()
      await page
        .getByRole("option", { name: filter.option, exact: true })
        .first()
        .click()
      await expect(page, `${filter.aria} → ${filter.param}`).toHaveURL(
        new RegExp(filter.param),
      )
      await waitForMainText(page)
    }

    // Four filters are active at once — the reset button appears and clears all.
    const reset = page.getByRole("button", { name: "پاک کردن" })
    await expect(reset).toBeVisible()
    await reset.click()
    await expect(page).toHaveURL(/\/requests\/correspondence\/outbox$/)

    await expectHealthyPage(page, health, "outbox filters")
    health.stop()
  })

  test("an impossible filter combination renders the empty state, not a broken list", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/requests/correspondence/outbox?status=Cancelled&type=report")
    const mainText = await waitForMainText(page)

    expect(mainText).toMatch(/صندوق خروجی خالی است|مکاتبه‌ای یافت نشد/)
    await expectHealthyPage(page, health, "outbox empty state")
    health.stop()
  })

  test("date range pickers are present and the reset clears them", async ({ page }) => {
    await page.goto("/requests/correspondence/outbox?fromDate=2025-01-01T00:00:00.000Z")
    await waitForMainText(page)

    await expect(page.getByText("از تاریخ", { exact: true })).toBeVisible()
    await expect(page.getByText("تا تاریخ", { exact: true })).toBeVisible()

    await page.getByRole("button", { name: "پاک کردن" }).click()
    await expect(page).not.toHaveURL(/fromDate=/)
  })
})

test.describe("Correspondence drafts — content", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("the drafts view renders its own empty state instead of the inbox one", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/requests/correspondence/drafts")
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("پیش‌نویس‌های مکاتبات")
    // Only the Employee/Ordinary roles can create drafts, and they cannot, so
    // this list is empty in the seed — assert the variant, not a count.
    expect(mainText).toMatch(/پیش‌نویسی وجود ندارد|هنوز مکاتبه‌ای/)

    await expectHealthyPage(page, health, "drafts view")
    health.stop()
  })
})

test.describe("Correspondence bulk actions — selection", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("select-all toggles every visible letter and the toolbar count follows", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const cards = page.locator("div[class*='group/letter']")
    const visible = await cards.count()
    test.skip(visible === 0, "inbox is empty — nothing to select")

    await page.getByRole("button", { name: "انتخاب همه" }).first().click()
    await expect(page.getByText(`${faDigits(visible)} مکاتبه انتخاب شده`)).toBeVisible()

    for (const button of ["خوانده‌شده", "بایگانی", "لغو", "تخصیص"]) {
      await expect(
        page.getByRole("button", { name: button, exact: true }).first(),
        `bulk action "${button}"`,
      ).toBeVisible()
    }

    await page.getByRole("button", { name: "لغو انتخاب همه" }).first().click()
    await expect(page.getByText(/مکاتبه انتخاب شده/)).toHaveCount(0)

    await expectHealthyPage(page, health, "bulk selection")
    health.stop()
  })

  test("bulk cancel demands a reason before it touches anything", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const first = page.locator("div[class*='group/letter']").first()
    test.skip((await first.count()) === 0, "inbox is empty — nothing to select")

    await first.getByRole("checkbox", { name: "انتخاب مکاتبه" }).check()
    await page.getByRole("button", { name: "لغو", exact: true }).first().click()

    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("لغو مکاتبات انتخاب‌شده")).toBeVisible()
    await dialog.getByRole("button", { name: "لغو مکاتبات" }).click()
    await expect(dialog.getByText("دلیل لغو را وارد کنید.")).toBeVisible()

    await page.keyboard.press("Escape")
    await expectHealthyPage(page, health, "bulk cancel validation")
    health.stop()
  })
})
