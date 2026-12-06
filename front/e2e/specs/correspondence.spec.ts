import { expect, test } from "@playwright/test"

import { storageStateFor } from "../support/api"
import { expectHealthyPage, waitForMainText, watchPageHealth } from "../support/page-health"
import { faDigits } from "../support/domain"
import { inboxTotal } from "../support/correspondence"

test.describe("Correspondence center — Manager", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("inbox, tasks, reports and settings render for managers", async ({ page }) => {
    const health = watchPageHealth(page)

    const routes: { path: string; heading: RegExp }[] = [
      { path: "/admin/correspondence", heading: /همه مکاتبات/ },
      { path: "/admin/correspondence/tasks", heading: /وظایف من/ },
      { path: "/admin/correspondence/reports", heading: /گزارش مکاتبات/ },
      { path: "/admin/correspondence/settings", heading: /قالب‌ها، دسته‌بندی‌ها و قواعد/ },
      { path: "/admin/correspondence/new", heading: /مکاتبه جدید/ },
      { path: "/admin/correspondence/templates", heading: /قالب‌ها، دسته‌بندی‌ها و قواعد/ },
      { path: "/admin/correspondence/categories", heading: /قالب‌ها، دسته‌بندی‌ها و قواعد/ },
      { path: "/admin/correspondence/rules", heading: /قالب‌ها، دسته‌بندی‌ها و قواعد/ },
    ]

    for (const route of routes) {
      const response = await page.goto(route.path)
      expect(response?.status() ?? 0, `${route.path}: HTTP status`).toBeLessThan(400)

      const mainText = await waitForMainText(page)
      expect(mainText, `${route.path}: heading did not render`).toMatch(route.heading)

      await expectHealthyPage(page, health, route.path)
    }

    health.stop()
  })

  test("settings tabs expose template, category and rule managers", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/admin/correspondence/settings")
    await waitForMainText(page)

    for (const tab of ["دسته‌بندی‌ها", "قواعد خودکارسازی", "قالب‌ها"]) {
      await page.getByRole("tab", { name: tab }).click()
      await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true")
    }

    await expect(page.getByRole("button", { name: /قالب جدید/ })).toBeVisible()
    await expectHealthyPage(page, health, "/admin/correspondence/settings")
    health.stop()
  })

  test("compose validates required subject", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/admin/correspondence/new")
    await waitForMainText(page)

    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click()
    await expect(page.getByText("موضوع مکاتبه الزامی است")).toBeVisible()

    await expectHealthyPage(page, health, "/admin/correspondence/new")
    health.stop()
  })
})

test.describe("Correspondence center — OrgHead", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("orghead correspondence routes render", async ({ page }) => {
    const health = watchPageHealth(page)
    const routes: { path: string; heading: RegExp }[] = [
      { path: "/orghead/correspondence", heading: /مکاتبات/ },
      { path: "/orghead/correspondence/tasks", heading: /وظایف من/ },
      { path: "/orghead/correspondence/reports", heading: /گزارش مکاتبات/ },
      { path: "/orghead/correspondence/settings", heading: /قالب‌ها، دسته‌بندی‌ها و قواعد/ },
      { path: "/orghead/correspondence/new", heading: /مکاتبه جدید/ },
    ]

    for (const route of routes) {
      const response = await page.goto(route.path)
      expect(response?.status() ?? 0, `${route.path}: HTTP status`).toBeLessThan(400)
      const mainText = await waitForMainText(page)
      expect(mainText, `${route.path}: heading did not render`).toMatch(route.heading)
      await expectHealthyPage(page, health, route.path)
    }

    health.stop()
  })

  test("rich text editor toolbar icons render at their theme size", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence/new")
    await waitForMainText(page)

    const buttons = page.getByRole("toolbar").first().getByRole("button")
    expect(await buttons.count(), "editor toolbar buttons").toBeGreaterThan(10)

    for (const button of await buttons.all()) {
      const label = (await button.getAttribute("aria-label")) ?? "toolbar icon"
      const iconBox = await button.locator("svg").boundingBox()

      expect(iconBox, `${label}: icon has no rendered box`).toBeTruthy()
      expect(
        iconBox!.width,
        `${label}: size-4 must render 16px, not the broken 4px scale`,
      ).toBeGreaterThanOrEqual(15)
      expect(
        iconBox!.height,
        `${label}: size-4 must render 16px, not the broken 4px scale`,
      ).toBeGreaterThanOrEqual(15)
    }

    await expectHealthyPage(page, health, "/orghead/correspondence/new")
    health.stop()
  })

  test("inbox tabs show API totals and navigate to the matching filter", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const filters = [
      { label: "همه", filter: "all" as const },
      { label: "خوانده‌نشده", filter: "unread" as const },
      { label: "دارای تأخیر", filter: "overdue" as const },
      { label: "در انتظار امضا", filter: "pendingSignature" as const },
      { label: "پیش‌نویس‌ها", filter: "drafts" as const },
    ]

    for (const item of filters) {
      const total = await inboxTotal("orgHead", item.filter)
      expect(total, `${item.label}: API total`).toBeGreaterThanOrEqual(0)

      const tab = page.getByRole("tab", { name: new RegExp(`^${item.label}`) })
      await expect(tab).toContainText(faDigits(total))
    }

    await page.getByRole("tab", { name: /^دارای تأخیر/ }).click()
    await expect(page).toHaveURL(/filter=overdue/)

    await expectHealthyPage(page, health, "/orghead/correspondence?filter=overdue")
    health.stop()
  })

  test("notification bell opens", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const bell = page.getByRole("button", { name: /اعلان‌ها/ }).first()
    await bell.click()
    await expect(page.getByText("اعلان‌ها").last()).toBeVisible()

    await expectHealthyPage(page, health, "/orghead/correspondence (bell)")
    health.stop()
  })
})

test.describe("Correspondence center — UnitHead", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("unit-head correspondence routes render", async ({ page }) => {
    const health = watchPageHealth(page)
    const routes: { path: string; heading: RegExp }[] = [
      { path: "/unit-head/correspondence", heading: /مکاتبات/ },
      { path: "/unit-head/correspondence/tasks", heading: /وظایف من/ },
      { path: "/unit-head/correspondence/reports", heading: /گزارش مکاتبات/ },
      { path: "/unit-head/correspondence/new", heading: /مکاتبه جدید/ },
    ]

    for (const route of routes) {
      const response = await page.goto(route.path)
      expect(response?.status() ?? 0, `${route.path}: HTTP status`).toBeLessThan(400)
      const mainText = await waitForMainText(page)
      expect(mainText, `${route.path}: heading did not render`).toMatch(route.heading)
      await expectHealthyPage(page, health, route.path)
    }

    health.stop()
  })
})

test.describe("Correspondence center — Employee request panel", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("inbox, outbox, drafts and tasks render", async ({ page }) => {
    const health = watchPageHealth(page)
    const routes: { path: string; heading: RegExp }[] = [
      { path: "/requests/correspondence", heading: /صندوق ورودی مکاتبات/ },
      { path: "/requests/correspondence/outbox", heading: /صندوق خروجی مکاتبات/ },
      { path: "/requests/correspondence/drafts", heading: /پیش‌نویس‌های مکاتبات/ },
      { path: "/requests/correspondence/tasks", heading: /وظایف من/ },
    ]

    for (const route of routes) {
      const response = await page.goto(route.path)
      expect(response?.status() ?? 0, `${route.path}: HTTP status`).toBeLessThan(400)
      const mainText = await waitForMainText(page)
      expect(mainText, `${route.path}: heading did not render`).toMatch(route.heading)
      await expectHealthyPage(page, health, route.path)
    }

    await page.goto("/requests/correspondence/outbox")
    await waitForMainText(page)
    await page.getByLabel("فیلتر وضعیت").click()
    await page.getByRole("option", { name: "پیش‌نویس", exact: true }).click()
    await expect(page).toHaveURL(/status=Draft/)

    health.stop()
  })
})
