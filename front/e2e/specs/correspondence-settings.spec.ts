import { expect, test, type Page } from "@playwright/test"

import { storageStateFor } from "../support/api"
import { uniqueTag } from "../support/correspondence"
import { waitForMainText } from "../support/page-health"

test.describe("Correspondence settings — categories, templates and rules", () => {
  test.use({ storageState: storageStateFor("manager") })

  async function settings(page: Page, tab: string): Promise<void> {
    await page.goto("/admin/correspondence/settings")
    await waitForMainText(page)
    await page.getByRole("tab", { name: tab }).click()
    await expect(page.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true")
  }

  async function confirmDelete(page: Page, title: string): Promise<void> {
    const dialog = page.getByRole("dialog").filter({ hasText: title })
    await expect(dialog).toBeVisible()
    await dialog.getByRole("button", { name: "حذف", exact: true }).click()
  }

  test("creates and deletes a correspondence category", async ({ page }) => {
    test.skip(!process.env.E2E_ALLOW_MUTATIONS, "write-path spec; set E2E_ALLOW_MUTATIONS=1")

    const name = uniqueTag("دسته e2e")
    await settings(page, "دسته‌بندی‌ها")
    await page.getByRole("button", { name: "دسته‌بندی جدید" }).click()

    const dialog = page.getByRole("dialog").filter({ hasText: "دسته‌بندی جدید" })
    await dialog.getByRole("textbox", { name: /^نام دسته‌بندی/ }).fill(name)
    await dialog.getByRole("button", { name: "ایجاد دسته‌بندی" }).click()

    await expect(page.getByText("دسته‌بندی ایجاد شد.")).toBeVisible()
    const row = page.locator("div.flex.flex-wrap.items-center.justify-between").filter({ hasText: name }).first()
    await expect(row).toContainText(name)
    await expect(row).toBeVisible()

    await row.getByRole("button", { name: "حذف", exact: true }).click()
    await confirmDelete(page, "حذف دسته‌بندی")
    await expect(page.getByText("دسته‌بندی حذف شد.")).toBeVisible()
    await expect(page.getByText(name, { exact: true })).toHaveCount(0)
  })

  test("creates and deletes a correspondence template", async ({ page }) => {
    test.skip(!process.env.E2E_ALLOW_MUTATIONS, "write-path spec; set E2E_ALLOW_MUTATIONS=1")

    const name = uniqueTag("قالب e2e")
    await settings(page, "قالب‌ها")
    await page.getByRole("button", { name: "قالب جدید" }).click()

    const dialog = page.getByRole("dialog").filter({ hasText: "قالب مکاتبه جدید" })
    await dialog.getByRole("textbox", { name: /^نام قالب/ }).fill(name)
    await dialog.getByRole("textbox", { name: /^قالب موضوع/ }).fill("موضوع {{subject}}")
    await dialog.getByRole("textbox", { name: /^قالب متن/ }).fill("متن نمونه برای آزمون")
    await dialog.getByRole("button", { name: "ایجاد قالب" }).click()

    await expect(page.getByText("قالب ایجاد شد.")).toBeVisible()
    const card = page.locator('[data-slot="card"]').filter({ hasText: name }).first()
    await expect(card).toContainText(name)

    await card.getByRole("button", { name: "حذف", exact: true }).click()
    await confirmDelete(page, "حذف قالب")
    await expect(page.getByText("قالب حذف شد.")).toBeVisible()
    await expect(page.getByText(name, { exact: false })).toHaveCount(0)
  })

  test("creates and deletes an automation rule", async ({ page }) => {
    test.skip(!process.env.E2E_ALLOW_MUTATIONS, "write-path spec; set E2E_ALLOW_MUTATIONS=1")

    const name = uniqueTag("قاعده e2e")
    await settings(page, "قواعد خودکارسازی")
    await page.getByRole("button", { name: "قاعده جدید" }).click()

    const dialog = page.getByRole("dialog").filter({ hasText: "قاعده خودکارسازی جدید" })
    await dialog.getByRole("textbox", { name: /^نام قاعده/ }).fill(name)
    await dialog.getByRole("button", { name: "شرط", exact: true }).click()
    await dialog.getByRole("textbox", { name: /^مقدار/ }).fill("e2e")
    await dialog.getByRole("button", { name: "اقدام", exact: true }).click()
    await dialog.getByRole("button", { name: "ایجاد قاعده" }).click()

    await expect(page.getByText("قاعده ایجاد شد.")).toBeVisible()
    const card = page.locator('[data-slot="card"]').filter({ hasText: name }).first()
    await expect(card).toContainText(name)

    await card.getByRole("button", { name: "حذف", exact: true }).click()
    await confirmDelete(page, "حذف قاعده")
    await expect(page.getByText("قاعده حذف شد.")).toBeVisible()
    await expect(page.getByText(name, { exact: false })).toHaveCount(0)
  })
})
