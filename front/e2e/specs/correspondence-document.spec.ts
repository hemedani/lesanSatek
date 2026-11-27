import { expect, test, type Page } from "@playwright/test"

import { storageStateFor } from "../support/api"
import {
  cleanupBySearch,
  correspondenceContext,
  createCorrespondence,
  uniqueTag,
} from "../support/correspondence"
import { expectHealthyPage, waitForMainText, watchPageHealth } from "../support/page-health"

const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"

/**
 * Opens a list route and returns the href of the first rendered letter.
 *
 * Document rendering is asserted against whatever the inbox holds instead of a
 * hard-coded id, so the suite keeps working after a reseed.
 */
async function firstLetterHref(page: Page, listPath: string): Promise<string> {
  await page.goto(listPath)
  await waitForMainText(page)

  const hrefs = await page.evaluate(() =>
    Array.from(document.querySelectorAll("main a[href]")).map(
      (anchor) => anchor.getAttribute("href") ?? "",
    ),
  )
  const href = hrefs.find((candidate) =>
    /\/correspondence\/[a-f0-9]{24}$/.test(candidate),
  )

  expect(href, `${listPath} rendered no letter link`).toBeTruthy()
  return href as string
}

test.describe("Correspondence document — layout", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("letter sheet, metadata, info panel and workflow timeline all render", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    // The workspace switches to a tabbed single-column layout below `xl`, so
    // pin the desktop width when asserting on the two-column view.
    await page.setViewportSize({ width: 1440, height: 1000 })
    const href = await firstLetterHref(page, "/orghead/correspondence")

    await page.goto(href)
    const mainText = await waitForMainText(page)

    // Sheet: status + direction + confidentiality badges next to the subject.
    expect(mainText).toMatch(
      /پیش‌نویس|ثبت‌شده|در جریان|در انتظار امضا|تأییدشده|ارسال‌شده|دریافت‌شده|پاسخ داده‌شده|تکمیل‌شده|ردشده|بایگانی‌شده|لغوشده/,
    )
    expect(mainText).toMatch(/ورودی|خروجی|داخلی/)

    // Sheet metadata rows. The workspace renders a desktop sheet *and* a mobile
    // tabbed copy, so match the visible one.
    for (const label of ["نوع", "فرستنده", "مسئول اقدام", "واحد مالک"]) {
      await expect(
        page
          .getByRole("main")
          .getByText(label, { exact: true })
          .filter({ visible: true })
          .first(),
        `sheet metadata row "${label}"`,
      ).toBeVisible()
    }

    // The aside repeats the full record.
    for (const label of [
      "اطلاعات مکاتبه",
      "نوع مکاتبه",
      "جهت",
      "وضعیت",
      "اولویت",
      "محرمانگی",
      "افراد و واحدها",
      "زمان‌ها",
    ]) {
      await expect(
        page
          .getByRole("main")
          .getByText(label, { exact: true })
          .filter({ visible: true })
          .first(),
        `info panel row "${label}"`,
      ).toBeVisible()
    }

    // Attachments always render a section, even when empty.
    await expect(
      page
        .getByRole("main")
        .getByText("پیوست‌ها", { exact: true })
        .filter({ visible: true })
        .first(),
    ).toBeVisible()
    expect(mainText).toMatch(
      /پیوستی برای این مکاتبه ثبت نشده است\.|پیوست/,
    )

    // Workflow timeline: heading (with an event count badge) + creation event.
    await expect(
      page
        .getByRole("main")
        .getByText("گردش کار", { exact: false })
        .filter({ visible: true })
        .first(),
    ).toBeVisible()
    await expect(
      page
        .getByRole("main")
        .getByText("ایجاد", { exact: true })
        .filter({ visible: true })
        .first(),
    ).toBeVisible()

    await expectHealthyPage(page, health, "correspondence document")
    health.stop()
  })

  test("the mobile layout exposes body, workflow, attachments and info as tabs", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const href = await firstLetterHref(page, "/orghead/correspondence")

    await page.goto(href)
    await waitForMainText(page)

    for (const tab of ["متن", "گردش کار", "پیوست‌ها", "اطلاعات"]) {
      const control = page.getByRole("tab", { name: tab, exact: true }).first()
      await expect(control, `mobile tab "${tab}"`).toBeVisible()
      await control.click()
      await expect(control).toHaveAttribute("aria-selected", "true")
    }

    await expectHealthyPage(page, health, "mobile document tabs")
    health.stop()
  })

  test("back link returns to the panel inbox", async ({ page }) => {
    const href = await firstLetterHref(page, "/orghead/correspondence")
    await page.goto(href)
    await waitForMainText(page)

    await page.getByRole("link", { name: /بازگشت به/ }).first().click()
    await expect(page).toHaveURL(/\/orghead\/correspondence$/)
    await waitForMainText(page)
  })

  test("a letter that is not in the inbox falls back to the not-found route", async ({
    page,
  }) => {
    // A syntactically valid but unknown id must not crash the page.
    await page.goto("/orghead/correspondence/000000000000000000000000")
    const mainText = await waitForMainText(page)

    expect(mainText).toMatch(/یافت نشد|دسترسی|خطا|تلاش مجدد/)
    await expect(
      page.getByRole("button", { name: "تلاش مجدد", exact: true }),
    ).toHaveCount(0)
  })
})

test.describe("Correspondence document — confidentiality", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("a Secret letter hides the AI assistant and shows the restriction banner", async ({
    page,
  }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("secret")
    const context = correspondenceContext("orgHead")
    const fixture = await createCorrespondence("orgHead", {
      subject: `سری ${tag}`,
      organizationId: context.organizationId,
      confidentiality: "Secret",
      status: "Registered",
    })

    await page.goto(`/orghead/correspondence/${fixture._id}`)
    const mainText = await waitForMainText(page)

    expect(mainText).toContain("مکاتبه سری")
    expect(mainText).toContain(
      "اشتراک‌گذاری و دستیار هوش مصنوعی برای این مکاتبه غیرفعال است",
    )
    await expect(
      page.getByRole("button", { name: "دستیار هوشمند", exact: true }),
    ).toHaveCount(0)

    // The restriction must not remove the ordinary workflow actions.
    await expect(
      page.getByRole("button", { name: "ارجاع", exact: true }).first(),
    ).toBeVisible()

    await expectHealthyPage(page, health, "secret letter")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("a Confidential letter keeps the AI assistant available", async ({ page }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("conf")
    const context = correspondenceContext("orgHead")
    const fixture = await createCorrespondence("orgHead", {
      subject: `محرمانه ${tag}`,
      organizationId: context.organizationId,
      confidentiality: "Confidential",
      status: "Registered",
    })

    await page.goto(`/orghead/correspondence/${fixture._id}`)
    const mainText = await waitForMainText(page)

    expect(mainText).not.toContain("مکاتبه سری")
    await expect(
      page.getByRole("button", { name: "دستیار هوشمند", exact: true }),
    ).toBeVisible()

    await expectHealthyPage(page, health, "confidential letter")
    health.stop()
    await cleanupBySearch(tag)
  })
})

test.describe("Correspondence document — action dialogs", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("every action dialog blocks submission until its required field is filled", async ({
    page,
  }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("dialogs")
    const context = correspondenceContext("orgHead")
    const fixture = await createCorrespondence("orgHead", {
      subject: `گفتگوها ${tag}`,
      organizationId: context.organizationId,
      status: "Registered",
    })

    await page.goto(`/orghead/correspondence/${fixture._id}`)
    await waitForMainText(page)

    const cases = [
      { action: "لغو", error: "دلیل لغو را وارد کنید." },
      { action: "تخصیص", error: "واحد مالک یا مسئول اقدام را تعیین کنید." },
      { action: "ارجاع", error: "حداقل یک مقصد ارجاع انتخاب کنید." },
    ]

    for (const item of cases) {
      await page.getByRole("button", { name: item.action, exact: true }).first().click()
      const dialog = page.getByRole("dialog")
      await expect(dialog, `${item.action}: dialog did not open`).toBeVisible()

      // Submit without filling anything.
      await dialog.getByRole("button", { name: item.action, exact: true }).click()
      await expect(
        dialog.getByText(item.error, { exact: true }),
        `${item.action}: expected "${item.error}"`,
      ).toBeVisible()

      await page.keyboard.press("Escape")
      await expect(dialog).toBeHidden()
    }

    // Nothing above should have changed the letter.
    await page.reload()
    const mainText = await waitForMainText(page)
    expect(mainText).toContain("ثبت‌شده")

    await expectHealthyPage(page, health, "action dialog validation")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("the refer dialog can stack multiple destinations and copy rows", async ({
    page,
  }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("referrows")
    const context = correspondenceContext("orgHead")
    const fixture = await createCorrespondence("orgHead", {
      subject: `چند مقصد ${tag}`,
      organizationId: context.organizationId,
      status: "Registered",
    })

    await page.goto(`/orghead/correspondence/${fixture._id}`)
    await waitForMainText(page)
    await page.getByRole("button", { name: "ارجاع", exact: true }).first().click()

    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("مقصد ۱")).toBeVisible()
    await expect(dialog.getByText("مقصد ۲")).toHaveCount(0)

    await dialog.getByRole("button", { name: "افزودن مقصد" }).click()
    await expect(dialog.getByText("مقصد ۲")).toBeVisible()

    // Each destination row carries its own instruction + flag controls.
    await expect(dialog.getByLabel(/^دستور/).nth(1)).toBeVisible()
    await expect(dialog.getByText("فقط اطلاع (رونوشت)").nth(1)).toBeVisible()
    await expect(dialog.getByText("مسدودکننده تکمیل").nth(1)).toBeVisible()

    await expectHealthyPage(page, health, "refer dialog rows")
    health.stop()
    await cleanupBySearch(tag)
  })
})
