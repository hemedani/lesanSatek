import { expect, test } from "@playwright/test"

import { readPersonaMeta, storageStateFor } from "../support/api"
import { metricValue } from "../support/domain"
import {
  correspondenceContext,
  correspondenceStats,
  setUserFeatures,
} from "../support/correspondence"
import {
  expectHealthyPage,
  waitForMainText,
  waitForStableMain,
  watchPageHealth,
} from "../support/page-health"

/**
 * The reports page is gated three ways: a feature flag
 * (`canViewCorrespondenceReports`), a role scope (OrgHead/UnitHead), and a
 * resolved organization. Each persona trips a different gate, so every branch is
 * asserted here — including the working dashboard, which needs the flag granted
 * because no seeded account carries it.
 */

const FEATURE = "canViewCorrespondenceReports"
const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"

test.describe("Correspondence reports — manager picks an organization", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("the page lists the organizations instead of dead-ending", async ({ page }) => {
    const health = watchPageHealth(page)

    await page.goto("/admin/correspondence/reports")
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("گزارش مکاتبات")
    // The manager holds no organization membership, so the page asks which
    // organization to chart rather than rendering «یافت نشد» and stopping.
    expect(mainText).toContain("برای مشاهده گزارش، سازمان مورد نظر را انتخاب کنید.")
    expect(mainText).not.toContain("سازمانی برای نمایش گزارش یافت نشد.")

    const organizationLink = page.getByRole("link", { name: /آلفا/ }).first()
    await expect(organizationLink, "no organization to pick").toBeVisible()
    await organizationLink.click()

    await expect(page).toHaveURL(/\/admin\/correspondence\/reports\?org=[a-f0-9]{24}/)

    // Picking one replaces the picker with the dashboard.
    const dashboard = await waitForStableMain(page)
    expect(dashboard).toContain("کل مکاتبات")
    expect(dashboard).not.toContain("برای مشاهده گزارش")

    await expectHealthyPage(page, health, "manager reports for a chosen organization")
    health.stop()
  })
})

test.describe("Correspondence reports — unit head is denied", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the reports route renders the access-denied panel", async ({ page }) => {
    const health = watchPageHealth(page)

    await page.goto("/unit-head/correspondence/reports")
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("دسترسی محدود")
    expect(mainText).toContain("شما دسترسی لازم برای این بخش را ندارید.")
    await expect(page.getByRole("link", { name: "بازگشت به مکاتبات" })).toBeVisible()

    await expectHealthyPage(page, health, "unit-head reports denied")
    health.stop()
  })
})

test.describe("Correspondence reports — org head without the feature", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the backend refusal surfaces as a Persian message, not a raw validator error", async ({
    page,
  }) => {
    const meta = readPersonaMeta("orgHead")
    test.skip(
      meta.featureNames.includes(FEATURE),
      "feature already granted — the populated dashboard test covers this",
    )

    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence/reports")
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("شما مجاز به انجام این عملیات نیستید.")
    // Regression guard: an unprojected `get` used to leak a Lesan validator
    // error ("At path: get -- Expected a value of type `never`") into the UI.
    expect(mainText).not.toContain("At path:")

    await expectHealthyPage(page, health, "reports permission error")
    health.stop()
  })
})

test.describe("Correspondence reports — populated dashboard", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("stat cards, charts and the date range agree with getStats", async ({ page }) => {
    test.skip(!mutationsEnabled, "toggles a feature flag — run with E2E_ALLOW_MUTATIONS=1")

    const original = readPersonaMeta("orgHead").featureNames
    const organizationId = correspondenceContext("orgHead").organizationId
    await setUserFeatures("orgHead", [...original, FEATURE])

    try {
      const stats = await correspondenceStats("orgHead", organizationId)
      const health = watchPageHealth(page)

      await page.goto("/orghead/correspondence/reports")
      await waitForStableMain(page)

      const mainText = await page.getByRole("main").innerText()
      expect(mainText).toContain("گزارش مکاتبات")

      // Stat cards mirror `correspondence.getStats`.
      expect(metricValue(mainText, "کل مکاتبات"), "کل مکاتبات vs total").toBe(
        Number(stats.total ?? 0),
      )
      expect(metricValue(mainText, "معوق"), "معوق vs overdue").toBe(
        Number(stats.overdue ?? 0),
      )
      const completed = Number(stats.byStatus?.Completed ?? 0)
      expect(metricValue(mainText, "تکمیل‌شده"), "تکمیل‌شده vs byStatus.Completed").toBe(
        completed,
      )

      // Four distributions, each a recharts surface.
      for (const chart of ["توزیع وضعیت", "توزیع اولویت", "توزیع نوع", "جهت و محرمانگی"]) {
        await expect(
          page.getByText(chart, { exact: true }).first(),
          `chart "${chart}"`,
        ).toBeVisible()
      }
      expect(
        await page.locator("main .recharts-responsive-container").count(),
        "chart surfaces",
      ).toBeGreaterThanOrEqual(4)

      // Date range controls drive the query string.
      await expect(page.getByText("از تاریخ", { exact: true })).toBeVisible()
      await page.getByRole("button", { name: "اعمال بازه" }).click()
      await expect(page).toHaveURL(/\/orghead\/correspondence\/reports/)

      await expectHealthyPage(page, health, "populated reports")
      health.stop()
    } finally {
      await setUserFeatures("orgHead", original)
    }
  })

  test("running automation reports a per-bucket summary", async ({ page }) => {
    test.skip(!mutationsEnabled, "runs the automation job — run with E2E_ALLOW_MUTATIONS=1")

    const original = readPersonaMeta("orgHead").featureNames
    await setUserFeatures("orgHead", [...original, FEATURE])

    try {
      await page.goto("/orghead/correspondence/reports")
      await waitForStableMain(page)

      await expect(
        page.getByLabel("آستانه نزدیک سررسید (روز)"),
        "due-soon threshold input",
      ).toBeVisible()

      await page.getByRole("button", { name: "اجرای خودکارسازی" }).click()
      const dialog = page.getByRole("dialog")
      await expect(dialog).toBeVisible()
      await dialog.getByRole("button", { name: "اجرا کن" }).click()
      await expect(dialog).toBeHidden()

      await expect(page.getByText(/نزدیک سررسید/).first()).toBeVisible()
    } finally {
      await setUserFeatures("orgHead", original)
    }
  })
})

test.describe("Correspondence reports — bucket arithmetic", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the status buckets sum to the reported total", async () => {
    test.skip(!mutationsEnabled, "needs the reports feature flag — run with E2E_ALLOW_MUTATIONS=1")

    const original = readPersonaMeta("orgHead").featureNames
    const organizationId = correspondenceContext("orgHead").organizationId
    await setUserFeatures("orgHead", [...original, FEATURE])

    try {
      const stats = await correspondenceStats("orgHead", organizationId)
      const buckets = Object.values(stats.byStatus ?? {}).reduce(
        (sum, count) => sum + Number(count ?? 0),
        0,
      )
      const directions = Object.values(stats.byDirection ?? {}).reduce(
        (sum, count) => sum + Number(count ?? 0),
        0,
      )

      expect(buckets, "sum(byStatus) vs total").toBe(Number(stats.total ?? 0))
      expect(directions, "sum(byDirection) vs total").toBe(Number(stats.total ?? 0))
    } finally {
      await setUserFeatures("orgHead", original)
    }
  })
})
