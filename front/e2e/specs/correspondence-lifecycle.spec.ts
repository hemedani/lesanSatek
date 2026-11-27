import { expect, test } from "@playwright/test"

import { readPersonaMeta, storageStateFor } from "../support/api"
import {
  addSignature,
  cleanupBySearch,
  clickAction,
  createCorrespondence,
  getCorrespondence,
  unitName,
  uniqueTag,
} from "../support/correspondence"
import {
  expectHealthyPage,
  waitForMainText,
  waitForStableMain,
  watchPageHealth,
} from "../support/page-health"

const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"
const ORG_HEAD = "orgHead" as const
const MANAGER = "manager" as const
const ORG_ID = "6adf60e6e36d2c9705892a29"

test.describe("Correspondence lifecycle — compose and drafts", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("compose saves a draft, edit updates it, and manager deletes it", async ({ page, browser }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("compose")
    const subject = `پیش‌نویس ${tag}`

    await page.goto("/orghead/correspondence/new")
    await waitForMainText(page)
    await page.getByRole("textbox", { name: /^موضوع/ }).fill(subject)
    await page.getByRole("textbox", { name: "متن مکاتبه" }).fill(`<p>متن ${tag}</p>`)
    // The select's accessible name is its label, not its placeholder (the
    // placeholder used to be the only name, which read poorly to a screen
    // reader). The recipient's internal unit is the one a draft requires.
    await page
      .getByRole("button", { name: "واحد داخلی" })
      .first()
      .click()
    const unitPopup = page.locator("[cmdk-root]").last()
    await unitPopup.getByText("مدیریت آلفا", { exact: false }).first().click()

    await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click()
    await expect(page).toHaveURL(/\/orghead\/correspondence\/[a-f0-9]{24}$/)
    await expect(page.getByText("پیش‌نویس", { exact: true }).filter({ visible: true }).first()).toBeVisible()

    const id = page.url().split("/").pop() as string
    await expect(getCorrespondence(ORG_HEAD, id)).resolves.toMatchObject({ status: "Draft" })

    await page.getByRole("button", { name: "ویرایش", exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/orghead/correspondence/${id}/edit$`))
    const editedSubject = `${subject} ویرایش‌شده`
    await page.getByRole("textbox", { name: /^موضوع/ }).fill(editedSubject)
    await page.getByRole("button", { name: "ذخیره تغییرات" }).click()
    await expect(page).toHaveURL(new RegExp(`/orghead/correspondence/${id}$`))
    await expect(
      page.getByText(editedSubject, { exact: false }).filter({ visible: true }).first(),
    ).toBeVisible()

    const managerContext = await browser.newContext({
      storageState: storageStateFor("manager"),
    })
    const managerPage = await managerContext.newPage()
    await managerPage.goto(`/admin/correspondence/${id}`)
    await waitForMainText(managerPage)
    await managerPage.getByRole("button", { name: "حذف", exact: true }).click()
    const confirm = managerPage.getByRole("dialog")
    await expect(confirm.getByText("حذف پیش‌نویس")).toBeVisible()
    await confirm.getByRole("button", { name: "حذف کن" }).click()
    await expect(managerPage).toHaveURL(/\/admin\/correspondence$/)
    await expect
      .poll(async () => {
        try {
          await getCorrespondence(ORG_HEAD, id)
          return "exists"
        } catch {
          return "removed"
        }
      })
      .toBe("removed")
    await managerContext.close()

    await expectHealthyPage(page, health, "compose draft flow")
    health.stop()
    await cleanupBySearch(tag)
  })
})

test.describe("Correspondence lifecycle — register, cancel and incoming reply", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("register a draft then cancel it with a reason", async ({ page }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("register")
    const fixture = await createCorrespondence(MANAGER, { subject: `ثبت ${tag}`, organizationId: ORG_ID })

    await page.goto(`/admin/correspondence/${fixture._id}`)
    await waitForMainText(page)

    await clickAction(page, "ثبت و شماره‌گذاری")
    const registerDialog = page.getByRole("dialog")
    await registerDialog.getByLabel("شماره مکاتبه").fill(`REG-${Date.now()}`)
    await registerDialog.getByRole("button", { name: "ثبت و شماره‌گذاری" }).click()
    await expect(page.getByText("ثبت‌شده", { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await expect(getCorrespondence(MANAGER, fixture._id)).resolves.toMatchObject({
      status: "Registered",
    })

    await clickAction(page, "لغو")
    const cancelDialog = page.getByRole("dialog")
    await cancelDialog.getByLabel("دلیل لغو").fill("لغو آزمایشی e2e")
    await cancelDialog.getByRole("button", { name: "لغو" }).click()
    await expect(page.getByText("لغوشده", { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await expect(getCorrespondence(MANAGER, fixture._id)).resolves.toMatchObject({
      status: "Cancelled",
    })

    await expectHealthyPage(page, health, "register cancel flow")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("receive an incoming letter and create a reply", async ({ page }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("reply")
    const fixture = await createCorrespondence(MANAGER, {
      subject: `پاسخ ${tag}`,
      organizationId: ORG_ID,
      status: "Registered",
      direction: "incoming",
    })

    await page.goto(`/admin/correspondence/${fixture._id}`)
    await waitForMainText(page)
    await clickAction(page, "دریافت")
    await page.getByRole("dialog").getByRole("button", { name: "دریافت" }).click()
    await expect(page.getByText("دریافت‌شده", { exact: true }).filter({ visible: true }).first()).toBeVisible()

    await clickAction(page, "پاسخ")
    await expect(page).toHaveURL(new RegExp(`/admin/correspondence/${fixture._id}/reply$`))
    await page.getByRole("textbox", { name: "متن پاسخ" }).fill(`متن پاسخ ${tag}`)
    await page.getByRole("button", { name: "ایجاد پاسخ" }).click()
    await expect(page).toHaveURL(/\/admin\/correspondence\/[a-f0-9]{24}$/)
    const replyId = page.url().split("/").pop() as string
    expect(replyId).not.toBe(fixture._id)
    await expect(getCorrespondence(MANAGER, replyId)).resolves.toMatchObject({
      status: "Draft",
      direction: "outgoing",
    })

    await expectHealthyPage(page, health, "reply flow")
    health.stop()
    await cleanupBySearch(tag)
  })
})

test.describe("Correspondence lifecycle — refer and signature", () => {
  test.use({ storageState: storageStateFor("manager") })

  test("refer to a unit and complete the routing from the unit-head task center", async ({
    page,
    browser,
  }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("refer")
    const targetUnitId = "6adf60e8e36d2c9705892a33"
    const targetUnit = await unitName(MANAGER, targetUnitId)
    const fixture = await createCorrespondence(MANAGER, {
      subject: `ارجاع ${tag}`,
      organizationId: ORG_ID,
      ownerUnitId: "6adf60e8e36d2c9705892a31",
      status: "Registered",
      direction: "incoming",
    })

    await page.goto(`/admin/correspondence/${fixture._id}`)
    await waitForMainText(page)
    await clickAction(page, "ارجاع")

    const dialog = page.getByRole("dialog")
    // Named by its label («واحد مقصد» on the routing tab, «واحد مالک» on the
    // assignment tab) rather than by the placeholder.
    await dialog
      .getByRole("button", { name: /واحد مقصد|واحد مالک/ })
      .first()
      .click()
    const popup = page.locator("[cmdk-root]").last()
    await popup.getByPlaceholder("جستجو...").fill(targetUnit)
    await popup.getByText(targetUnit, { exact: false }).first().click()
    await dialog.getByLabel("دستور (اختیاری)").fill(`بررسی ${tag}`)
    await dialog.getByRole("button", { name: "ارجاع" }).click()
    await expect(page.getByText("در جریان", { exact: true }).filter({ visible: true }).first()).toBeVisible()

    const unitHeadContext = await browser.newContext({
      storageState: storageStateFor("unitHeadWarehouse"),
    })
    const unitHeadPage = await unitHeadContext.newPage()
    const unitHealth = watchPageHealth(unitHeadPage)
    await unitHeadPage.goto("/unit-head/correspondence/tasks")
    await waitForMainText(unitHeadPage)
    const instruction = `بررسی ${tag}`
    await expect(
      unitHeadPage.getByText(instruction, { exact: false }).first(),
    ).toBeVisible()

    const taskCard = unitHeadPage
      .getByText(instruction, { exact: false })
      .first()
      .locator("xpath=ancestor::*[contains(@class,'rounded')][1]")
    await taskCard.getByRole("button", { name: "انجام شد" }).click()
    const taskDialog = unitHeadPage.getByRole("dialog")
    await taskDialog.getByLabel("توضیح", { exact: true }).fill(`انجام ${tag}`)
    await taskDialog.getByRole("button", { name: "ثبت انجام" }).click()
    await expect(unitHeadPage.getByRole("dialog")).toBeHidden()

    await expectHealthyPage(unitHeadPage, unitHealth, "unit-head task completion")
    unitHealth.stop()
    await unitHeadContext.close()

    await expectHealthyPage(page, health, "refer flow")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("sign a pending outgoing letter and send it", async ({ page, browser }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("sign")
    const fixture = await createCorrespondence(MANAGER, {
      subject: `امضا ${tag}`,
      organizationId: ORG_ID,
      status: "Registered",
      direction: "outgoing",
    })
    await addSignature(ORG_HEAD, fixture._id)

    await page.goto(`/admin/correspondence/${fixture._id}`)
    await waitForMainText(page)
    await expect(page.getByText("در انتظار امضا", { exact: true }).filter({ visible: true }).first()).toBeVisible()

    const signerContext = await browser.newContext({
      storageState: storageStateFor(ORG_HEAD),
    })
    const signerPage = await signerContext.newPage()
    const signerHealth = watchPageHealth(signerPage)
    await signerPage.goto(`/orghead/correspondence/${fixture._id}`)
    await waitForMainText(signerPage)
    await signerPage.getByRole("button", { name: "امضا", exact: true }).first().click()
    const signDialog = signerPage.getByRole("dialog")
    await signDialog.getByPlaceholder("توضیح امضا").fill(`امضا ${tag}`)
    await signDialog.getByRole("button", { name: "ثبت امضا" }).click()
    await expect(
      signerPage.getByText("تأییدشده", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible()
    await expectHealthyPage(signerPage, signerHealth, "sign flow")
    signerHealth.stop()
    await signerContext.close()

    await page.reload()
    await waitForMainText(page)
    await clickAction(page, "ارسال")
    await page.getByRole("dialog").getByRole("button", { name: "ارسال", exact: true }).click()
    await expect(page.getByText("ارسال‌شده", { exact: true }).filter({ visible: true }).first()).toBeVisible()
    await expect(getCorrespondence(MANAGER, fixture._id)).resolves.toMatchObject({
      status: "Sent",
    })

    await expectHealthyPage(page, health, "send flow")
    health.stop()
    await cleanupBySearch(tag)
  })
})

test.describe("Correspondence lifecycle — bulk archive", () => {
  // The admin panel only exposes the inbox (`/admin/correspondence`); the
  // outbox lives under `/requests`, which bounces the manager to `/admin`. So
  // the letters are created *for* the organisation head and selected in the
  // head's own inbox, which is the surface that carries the bulk toolbar.
  test.use({ storageState: storageStateFor(ORG_HEAD) })

  test("archive two selected letters from the inbox in bulk", async ({ page }) => {
    test.skip(!mutationsEnabled, "mutating test — run with E2E_ALLOW_MUTATIONS=1")

    const health = watchPageHealth(page)
    const tag = uniqueTag("bulk")
    const ownerUnitId = readPersonaMeta(ORG_HEAD).units[0]

    const first = await createCorrespondence(MANAGER, {
      subject: `گروهی الف ${tag}`,
      organizationId: ORG_ID,
      status: "Registered",
      ownerUnitId,
    })
    const second = await createCorrespondence(MANAGER, {
      subject: `گروهی ب ${tag}`,
      organizationId: ORG_ID,
      status: "Registered",
      ownerUnitId,
    })

    await page.goto("/orghead/correspondence")
    // Each letter card is a client component that replaces its checkbox node on
    // every selection change. `check()` verifies the resulting state after
    // clicking and therefore loops forever on a node that is swapped mid-action;
    // click once and assert the state on a freshly resolved locator instead.
    await waitForStableMain(page)

    const letterCard = (subject: string | undefined) =>
      page
        .locator("div[class*='group/letter']")
        .filter({ hasText: subject ?? "" })
        .first()

    const selectLetter = async (subject: string | undefined) => {
      const box = letterCard(subject).getByRole("checkbox", {
        name: "انتخاب مکاتبه",
      })
      await expect(box).toBeVisible()
      await box.click()
      await expect(box).toHaveAttribute("aria-checked", "true")
    }

    await selectLetter(first.subject)
    await expect(page.getByText("۱ مکاتبه انتخاب شده")).toBeVisible()

    await selectLetter(second.subject)
    await expect(page.getByText("۲ مکاتبه انتخاب شده")).toBeVisible()
    await page.getByRole("button", { name: "بایگانی", exact: true }).first().click()
    const confirm = page.getByRole("dialog").filter({ hasText: "بایگانی مکاتبات انتخاب‌شده" })
    await expect(confirm).toBeVisible()
    await confirm.getByRole("button", { name: "بایگانی", exact: true }).click()

    // A full success and a partial success render different toasts
    // («… با موفقیت به‌روزرسانی شد.» vs «… انجام شد.» plus an error). Which one
    // appears is not the contract — the persisted status below is.
    await expect(
      page.getByText(/[۰-۹]+ مکاتبه (با موفقیت به‌روزرسانی شد|انجام شد)/),
    ).toBeVisible({ timeout: 30_000 })
    await expectHealthyPage(page, health, "bulk archive flow")
    health.stop()

    // Park the app before verifying persistence. The inbox keeps issuing
    // requests as the organisation head, and a concurrent request from another
    // persona clobbers the framework's module-level request context (known
    // issue 18) — the poll would then die with "Active role not found" instead
    // of reporting the status it actually observed.
    await page.goto("about:blank")

    await expect
      .poll(async () => (await getCorrespondence(MANAGER, first._id))?.status, {
        message: "the first letter was not archived",
        timeout: 30_000,
      })
      .toBe("Archived")

    await expect
      .poll(async () => (await getCorrespondence(MANAGER, second._id))?.status, {
        message: "the second letter was not archived",
        timeout: 30_000,
      })
      .toBe("Archived")

    await cleanupBySearch(tag)
  })
})
