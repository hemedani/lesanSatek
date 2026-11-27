import { expect, test } from "@playwright/test"

import { readPersonaMeta, storageStateFor } from "../support/api"
import {
  cleanupBySearch,
  correspondenceContext,
  createCorrespondence,
  uniqueTag,
} from "../support/correspondence"
import { expectHealthyPage, waitForMainText, watchPageHealth } from "../support/page-health"

const mutationsEnabled = process.env.E2E_ALLOW_MUTATIONS === "1"

test.describe("Correspondence access control — store head", () => {
  test.use({ storageState: storageStateFor("storeHead") })

  test("a store head cannot open the organization correspondence panel", async ({ page }) => {
    await page.goto("/orghead/correspondence")
    await expect(page).toHaveURL(/\/storehead$/)
    await expect(page.getByRole("main")).toContainText("داشبورد مدیریت فروشگاه")
  })

  test("a store head is refused by the admin shell before any data call", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/admin/correspondence")

    // `app/admin/layout.tsx` gates on the server and `auth-guard.tsx` narrows
    // ADMIN_ROLES to Manager/Admin/OrgHead, so a store head never reaches the
    // correspondence shell — it is redirected to its own panel before any
    // letter can stream, not merely denied after the fact.
    await expect(page).toHaveURL(/\/storehead$/)
    await expect(page.getByRole("main")).toContainText("داشبورد مدیریت فروشگاه")
    await expect(
      page.locator("div[class*='group/letter']"),
      "no letters may render for a store head",
    ).toHaveCount(0)
    await expectHealthyPage(page, health, "admin gate for a store head")
    health.stop()
  })
})

test.describe("Correspondence access control — employee panel guards", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("an employee is redirected from the admin correspondence panel", async ({ page }) => {
    await page.goto("/admin/correspondence")
    // The account also holds a UnitHead role, so the guard lands on that panel.
    await expect(page).toHaveURL(/\/unit-head$/)
    await expect(page.getByRole("main")).toContainText("داشبورد واحد")
  })

  /**
   * Pins down behaviour that is currently *too permissive*. This test is written
   * to fail the moment the guard is added, which is the signal to delete it.
   * See "Known issues" in e2e/README.md.
   */
  test("gap: an employee can open the OrgHead compose form", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/correspondence/new")
    const mainText = await waitForMainText(page)

    // Expected: a redirect to the employee panel. Actual: the form renders.
    expect(page.url()).toContain("/orghead/correspondence/new")
    expect(mainText).toContain("مکاتبه جدید")

    await expectHealthyPage(page, health, "employee on orghead compose")
    health.stop()
  })
})

test.describe("Correspondence access control — finance unit head", () => {
  test.use({ storageState: storageStateFor("unitHeadFinance") })

  test("a finance unit head is redirected from the admin correspondence panel", async ({
    page,
  }) => {
    await page.goto("/admin/correspondence")
    await expect(page).toHaveURL(/\/unit-head$/)
  })
})

test.describe("Correspondence access control — org head", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  /**
   * Also a tracked gap: the admin directory is not scoped to the admin role.
   */
  test("gap: an org head can open the admin user directory", async ({ page }) => {
    const health = watchPageHealth(page)
    await page.goto("/admin/users")
    const mainText = await waitForMainText(page)

    expect(page.url()).toContain("/admin/users")
    expect(mainText).toContain("کاربران")

    await expectHealthyPage(page, health, "orghead on admin users")
    health.stop()
  })
})

test.describe("Correspondence access control — employee scope", () => {
  test.use({ storageState: storageStateFor("employee") })

  test("the inbox only lists letters assigned to the employee", async ({ page }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("empinbox")
    const employeeId = readPersonaMeta("employee").userId

    const assigned = await createCorrespondence("orgHead", {
      subject: `تخصیص‌شده ${tag}`,
      organizationId: correspondenceContext("orgHead").organizationId,
      status: "Registered",
      direction: "incoming",
      assignedToId: employeeId,
    })
    const other = await createCorrespondence("orgHead", {
      subject: `تخصیص‌نشده ${tag}`,
      organizationId: correspondenceContext("orgHead").organizationId,
      status: "Registered",
      direction: "incoming",
    })

    await page.goto("/requests/correspondence")
    await waitForMainText(page)

    await expect(
      page.locator("div[class*='group/letter']").filter({ hasText: assigned.subject }),
      "assigned letter should appear in the employee inbox",
    ).toBeVisible()
    await expect(
      page.locator("div[class*='group/letter']").filter({ hasText: other.subject }),
      "unassigned letter must not leak into the employee inbox",
    ).toHaveCount(0)

    await expectHealthyPage(page, health, "employee inbox scope")
    health.stop()
    await cleanupBySearch(tag)
  })

  test("destructive actions stay hidden from an employee", async ({ page }) => {
    test.skip(!mutationsEnabled, "creates fixtures — run with E2E_ALLOW_MUTATIONS=1")
    const health = watchPageHealth(page)
    const tag = uniqueTag("empreply")
    const employeeId = readPersonaMeta("employee").userId

    const fixture = await createCorrespondence("orgHead", {
      subject: `پاسخ کارمند ${tag}`,
      organizationId: correspondenceContext("orgHead").organizationId,
      status: "Registered",
      direction: "incoming",
      assignedToId: employeeId,
    })

    await page.goto(`/requests/correspondence/${fixture._id}`)
    await waitForMainText(page)

    // Manager/Admin-only actions must never be offered to an employee.
    for (const forbidden of ["ویرایش", "حذف", "تخصیص", "ثبت و شماره‌گذاری"]) {
      await expect(
        page.getByRole("button", { name: forbidden, exact: true }),
        `employee must not be offered "${forbidden}"`,
      ).toHaveCount(0)
    }

    /**
     * Tracked gap: `permissionsFromUser` unions *every* role the account holds
     * instead of the active one. This account also carries UnitHead, so the
     * Employee session is offered `ارجاع`. Flip this assertion once permissions
     * are derived from the active role only.
     */
    await expect(
      page.getByRole("button", { name: "ارجاع", exact: true }).first(),
      "known gap: the refer action leaks from the UnitHead role",
    ).toBeVisible()

    await expectHealthyPage(page, health, "employee letter permissions")
    health.stop()
    await cleanupBySearch(tag)
  })
})
