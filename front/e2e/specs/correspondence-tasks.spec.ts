import { expect, test } from "@playwright/test"

import { storageStateFor } from "../support/api"
import { faDigits } from "../support/domain"
import {
  cleanupBySearch,
  correspondenceContext,
  createCorrespondence,
  pendingTaskIds,
  referCorrespondence,
  unreadNotificationCount,
  uniqueTag,
} from "../support/correspondence"
import { expectHealthyPage, waitForMainText, watchPageHealth } from "../support/page-health"

const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"

test.describe("Correspondence tasks — task center", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the task center groups work by due date and offers an action per task", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const tasks = await pendingTaskIds("unitHeadWarehouse")

    await page.goto("/unit-head/correspondence/tasks")
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("وظایف من")

    if (tasks.length === 0) {
      expect(mainText).toMatch(/وظیفه‌ای در انتظار شما نیست/)
      await expectHealthyPage(page, health, "empty task center")
      health.stop()
      return
    }

    // Grouped buckets: overdue / today / this week / later.
    expect(mainText).toMatch(/عقب‌افتاده|امروز|این هفته|بعدتر/)

    const firstCard = page.locator("main section").first().locator("[class*='rounded']").first()
    await expect(firstCard).toBeVisible()

    // Every actionable task offers the decision + completion pair.
    await expect(
      page.getByRole("button", { name: "انجام شد", exact: true }).first(),
    ).toBeVisible()

    await expectHealthyPage(page, health, "task center")
    health.stop()
  })
})

test.describe("Correspondence tasks — decisions", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("a referred letter can be read, approved and removed from the queue", async ({
    page,
  }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("taskapprove")
    const targetUnitId = correspondenceContext("unitHeadWarehouse").unitId

    test.skip(!targetUnitId, "unit-head persona has no unit scope")

    const fixture = await createCorrespondence("orgHead", {
      subject: `وظیفه تأیید ${tag}`,
      organizationId: correspondenceContext("orgHead").organizationId,
      status: "Registered",
      direction: "incoming",
    })
    const instruction = `تأیید ${tag}`
    await referCorrespondence("orgHead", fixture._id, targetUnitId as string, {
      instruction,
      isBlocking: true,
    })

    await page.goto("/unit-head/correspondence/tasks")
    await waitForMainText(page)

    const card = page
      .locator("[class*='rounded']")
      .filter({ hasText: instruction })
      .last()
    await expect(card, "referred task did not reach the unit-head queue").toBeVisible()

    // 1. Mark read — the button only exists while the task is unread.
    const markRead = card.getByRole("button", { name: "خوانده شد" })
    if ((await markRead.count()) > 0) {
      await markRead.click()
      await expect(markRead).toHaveCount(0)
    }

    // 2. Approve with a comment.
    await card.getByRole("button", { name: "تأیید", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("تأیید وظیفه")).toBeVisible()
    await dialog.getByLabel("توضیح").fill(`تأیید ${tag}`)
    await dialog.getByRole("button", { name: "تأیید", exact: true }).click()

    await expect(page.getByText("وظیفه تأیید شد.")).toBeVisible()
    await expect(
      page.locator("[class*='rounded']").filter({ hasText: instruction }),
    ).toHaveCount(0)

    await expectHealthyPage(page, health, "task approve")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("a referred letter can be rejected with a reason", async ({ page }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("taskreject")
    const targetUnitId = correspondenceContext("unitHeadWarehouse").unitId

    test.skip(!targetUnitId, "unit-head persona has no unit scope")

    const fixture = await createCorrespondence("orgHead", {
      subject: `وظیفه رد ${tag}`,
      organizationId: correspondenceContext("orgHead").organizationId,
      status: "Registered",
      direction: "incoming",
    })
    const instruction = `رد ${tag}`
    await referCorrespondence("orgHead", fixture._id, targetUnitId as string, {
      instruction,
      isBlocking: true,
    })

    await page.goto("/unit-head/correspondence/tasks")
    await waitForMainText(page)

    const card = page
      .locator("[class*='rounded']")
      .filter({ hasText: instruction })
      .last()
    await expect(card).toBeVisible()

    await card.getByRole("button", { name: "رد", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("heading", { name: "رد وظیفه" })).toBeVisible()
    await expect(dialog.getByText(/دلیل رد را وارد کنید/)).toBeVisible()

    // A rejection without a reason is not submittable at all.
    const submit = dialog.getByRole("button", { name: "رد وظیفه" })
    await expect(submit).toBeDisabled()

    await dialog.getByLabel("توضیح").fill(`رد ${tag}`)
    await expect(submit).toBeEnabled()
    await submit.click()

    await expect(page.getByText("وظیفه رد شد.")).toBeVisible()
    await expect(
      page.locator("[class*='rounded']").filter({ hasText: instruction }),
    ).toHaveCount(0)

    await expectHealthyPage(page, health, "task reject")
    health.stop()
    await cleanupBySearch(tag)
  })
})

test.describe("Correspondence notifications — header bell", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  const popover = (page: import("@playwright/test").Page) =>
    page.locator("[data-slot='popover-popup']")
  const items = (page: import("@playwright/test").Page) =>
    popover(page).locator("li button")

  test("the bell badge matches the API unread count and opens the list", async ({ page }) => {
    const health = watchPageHealth(page)
    const unread = await unreadNotificationCount("orgHead")
    expect(unread, "notification count API").toBeGreaterThanOrEqual(0)

    await page.goto("/orghead/correspondence")
    await waitForMainText(page)

    const bell = page.getByRole("button", { name: /^اعلان‌ها/ }).first()
    if (unread > 0) {
      await expect(bell).toHaveAttribute("aria-label", new RegExp(faDigits(unread)))
    } else {
      await expect(bell).toHaveAttribute("aria-label", "اعلان‌ها")
    }

    await bell.click()
    await expect(popover(page)).toBeVisible()
    await expect(popover(page).getByText("اعلان‌ها", { exact: true })).toBeVisible()
    await expect(popover(page).getByRole("button", { name: "خواندن همه" })).toBeVisible()

    if (unread === 0) {
      await expect(popover(page).getByText("اعلان خوانده‌نشده‌ای ندارید.")).toBeVisible()
      await expect(items(page)).toHaveCount(0)
    } else {
      // Every unread notification renders a row; the popover never shows more
      // rows than the API reports as unread.
      await expect(items(page).first()).toBeVisible()
      const rendered = await items(page).count()
      expect(rendered).toBeGreaterThan(0)
      expect(rendered).toBeLessThanOrEqual(unread)
    }

    await expectHealthyPage(page, health, "notification bell")
    health.stop()
  })

  test("clicking a notification marks it read and opens its letter when linked", async ({
    page,
  }) => {
    test.skip(!mutationsEnabled, "marks a notification read")
    const health = watchPageHealth(page)
    const unread = await unreadNotificationCount("orgHead")
    test.skip(unread === 0, "no unread notifications to click")

    await page.goto("/orghead/correspondence")
    await waitForMainText(page)
    await page.getByRole("button", { name: /^اعلان‌ها/ }).first().click()
    await items(page).first().click()

    // Reading the notification is unconditional; navigating depends on whether
    // the notification carries a correspondence link.
    await expect.poll(() => unreadNotificationCount("orgHead")).toBe(unread - 1)

    if (/\/orghead\/correspondence\/[a-f0-9]{24}$/.test(page.url())) {
      const mainText = await waitForMainText(page)
      expect(mainText.length).toBeGreaterThan(0)
      await expectHealthyPage(page, health, "notification target letter")
    }

    health.stop()
  })

  // «خواندن همه» used to mark exactly one notification per click and then
  // report a failure: `correspondenceNotification.payload` was declared
  // `optional(object({}))`, so Lesan built the pure projection as `payload: {}`
  // and MongoDB rejected every `findOneAndUpdate` *after* the write landed
  // (measured: unread 14 → 13 → 12 → 11). The model now uses `optional(any())`,
  // so one call must clear the whole list.
  test("mark-all-read empties the unread list and clears the badge", async ({ page }) => {
    test.skip(!mutationsEnabled, "clears notifications for the org head")
    const health = watchPageHealth(page)
    const unread = await unreadNotificationCount("orgHead")
    test.skip(unread === 0, "already read")

    await page.goto("/orghead/correspondence")
    await waitForMainText(page)
    const bell = page.getByRole("button", { name: /^اعلان‌ها/ }).first()
    await bell.click()
    await popover(page).getByRole("button", { name: "خواندن همه" }).click()

    // The badge is asserted first because its failure message carries the real
    // number of notifications that were left unread.
    await expect(bell).toHaveAttribute("aria-label", "اعلان‌ها")
    await expect(popover(page).getByText("اعلان خوانده‌نشده‌ای ندارید.")).toBeVisible()

    await expectHealthyPage(page, health, "mark all read")
    health.stop()

    // Park the app first: it keeps polling as the org head, and a concurrent
    // request from another persona clobbers the framework's request context
    // (known issue 18), which would surface as "Active role not found" here.
    await page.goto("about:blank")
    await expect
      .poll(() => unreadNotificationCount("orgHead"), { timeout: 20_000 })
      .toBe(0)
  })
})

test.describe("Correspondence notifications — other panels", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("the unit-head header renders the same bell", async ({ page }) => {
    await page.goto("/unit-head/correspondence")
    await waitForMainText(page)

    const bell = page.getByRole("button", { name: /^اعلان‌ها/ }).first()
    await expect(bell).toBeVisible()
    await bell.click()
    await expect(
      page.locator("[data-slot='popover-popup']").getByRole("button", { name: "خواندن همه" }),
    ).toBeVisible()
  })
})
