import { expect, test } from "@playwright/test"

import {
  activeRoleIdFor,
  callAs,
  countAs,
  storageStateFor,
} from "../support/api"
import {
  entityIds,
  metricValue,
  openPage,
  openFirstDetail,
} from "../support/domain"
import {
  expectHealthyPage,
  waitForStableMain,
  watchPageHealth,
} from "../support/page-health"

/**
 * The organisational-head panel: the tree, the people, and the guard rails.
 *
 * The organisation head is the highest role that is *scoped* — everything they
 * see must belong to their own organisation. A regression here leaks another
 * tenant's units and staff, which no smoke test would notice because the page
 * still renders perfectly.
 *
 * The seeded fixture has two organisations (آلفا and بتا) with one head each,
 * seven units per organisation, and a parallel set of `…@lesansatek.com`
 * accounts per organisation, so "the list is scoped" is provable by comparing
 * the two sessions rather than by eyeballing one.
 */

const ALPHA = "سازمان آلفا"
const BETA = "سازمان بتا"

interface UnitRow {
  _id?: string
  name?: string
  isActive?: boolean
  organization?: { _id?: string; name?: string }
}

/** Every unit the persona's role can see, straight from the API. */
async function unitsFor(key: "orgHead" | "manager"): Promise<UnitRow[]> {
  const roleId = activeRoleIdFor(key)

  const result = await callAs<UnitRow[]>(key, {
    service: "main",
    model: "unit",
    act: "gets",
    details: {
      set: { page: 1, limit: 200, activeRoleId: roleId },
      get: {
        _id: 1,
        name: 1,
        isActive: 1,
        organization: { _id: 1, name: 1 },
      },
    },
  }).catch((error: unknown) => {
    throw new Error(
      `unit.gets failed for ${key} (role ${roleId}): ${String(error).slice(0, 200)}`,
    )
  })

  if (!result.success) {
    throw new Error(
      `unit.gets failed for ${key} (role ${roleId}): ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }

  return Array.isArray(result.body) ? result.body : []
}

interface UserRow {
  email?: string
  organizations?: { name?: string }[]
}

async function membersFor(key: "orgHead" | "manager"): Promise<UserRow[]> {
  const result = await callAs<UserRow[]>(key, {
    service: "main",
    model: "user",
    act: "getUsers",
    details: {
      set: { page: 1, limit: 200, activeRoleId: activeRoleIdFor(key) },
      get: { _id: 1, email: 1, organizations: { _id: 1, name: 1 } },
    },
  })

  if (!result.success) {
    throw new Error(
      `user.getUsers failed: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }

  return Array.isArray(result.body) ? result.body : []
}

test.describe("Org head — dashboard", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the dashboard reports the request totals the API returns", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/orghead")

    await expect(
      page.getByRole("heading", { level: 1, name: "داشبورد سازمان" }),
    ).toBeVisible()

    const stats = await callAs<{
      pendingApprovalCount?: number
      purchasingRequestCounts?: { total?: number }
      prStatusDistribution?: { pendingFinalization?: number }
    }>("orgHead", {
      service: "main",
      model: "user",
      act: "dashboardStatistic",
      details: {
        set: { type: "orgHead", activeRoleId: activeRoleIdFor("orgHead") },
        get: {
          purchasingRequestCounts: 1,
          prStatusDistribution: 1,
          pendingApprovalCount: 1,
        },
      },
    })

    expect(stats.success, "dashboardStatistic must succeed for an org head").toBe(
      true,
    )

    const body = stats.body as {
      pendingApprovalCount?: number
      purchasingRequestCounts?: { total?: number }
      prStatusDistribution?: { pendingFinalization?: number }
    }

    expect(
      metricValue(text, "کل درخواست‌ها"),
      "«کل درخواست‌ها» must equal purchasingRequestCounts.total",
    ).toBe(body.purchasingRequestCounts?.total ?? 0)

    // The card is labelled "waiting for final approval" and reads the
    // `pendingFinalization` bucket — not `pendingApprovalCount`, which counts
    // the requests waiting on *this* user. Asserting the wrong one would pass
    // by coincidence whenever both are zero.
    expect(
      metricValue(text, "در انتظار تأیید نهایی"),
      "«در انتظار تأیید نهایی» must equal prStatusDistribution.pendingFinalization",
    ).toBe(body.prStatusDistribution?.pendingFinalization ?? 0)

    await expectHealthyPage(page, health, "orghead dashboard")
    health.stop()
  })

  test("every quick-access card opens a page inside the panel", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await openPage(page, "/orghead")

    const cards = page
      .getByRole("main")
      .locator('a[href^="/orghead/"], a[href^="/orghead"]')

    const hrefs = await cards.evaluateAll((anchors) =>
      Array.from(
        new Set(
          anchors
            .map((anchor) => anchor.getAttribute("href") ?? "")
            .filter((href) => href.startsWith("/orghead")),
        ),
      ),
    )

    // The dashboard is the panel's launcher: units, people, processes, chart,
    // inventory, consumption, movements and requests are all reachable from it.
    for (const expected of [
      "/orghead/units",
      "/orghead/users",
      "/orghead/processes",
      "/orghead/org-chart",
    ]) {
      expect(hrefs, `dashboard should link to ${expected}`).toContain(expected)
    }

    await expectHealthyPage(page, health, "orghead quick access")
    health.stop()
  })
})

test.describe("Org head — units", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the unit list is scoped to the head's own organisation", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/orghead/units")

    await expect(
      page.getByRole("heading", { level: 1, name: "واحدها" }),
    ).toBeVisible()

    // Serialised on purpose: the Lesan backend keeps the request context in a
    // single shared object, so two in-flight requests from different personas
    // can be served with each other's user and body (known issue 18). Awaiting
    // them one at a time is the only way to get a trustworthy answer.
    const own = await unitsFor("orgHead")
    const all = await unitsFor("manager")

    // The admin sees both tenants; the head must see a strict subset.
    expect(own.length, "the org head should see their own units").toBeGreaterThan(
      0,
    )
    expect(
      all.length,
      "the admin fixture should hold more units than one organisation",
    ).toBeGreaterThan(own.length)

    // Nothing foreign may appear, even under the same name pattern.
    const foreign = own.filter(
      (unit) => (unit.organization?.name ?? "") !== ALPHA,
    )
    expect(
      foreign.map((unit) => unit.organization?.name ?? "(none)"),
      `org head saw units outside ${ALPHA}`,
    ).toEqual([])

    // The rendered cards are exactly the units the API hands this role.
    const rendered = await entityIds(page, "/orghead/units")
    expect(
      rendered.length,
      "rendered unit cards must match the scoped API list",
    ).toBe(own.length)

    for (const unit of own) {
      expect(
        rendered,
        `unit ${unit.name ?? unit._id} is missing from the list`,
      ).toContain(unit._id as string)
    }

    // The header counters are derived from the same collection.
    expect(metricValue(text, "کل واحدها")).toBe(own.length)

    const active = own.filter((unit) => unit.isActive !== false).length
    expect(
      metricValue(text, "واحدهای فعال"),
      "active counter must equal the active units in scope",
    ).toBe(active)

    await expectHealthyPage(page, health, "orghead units")
    health.stop()
  })

  test("a unit detail shows its structure and contact sections", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const [unit] = await unitsFor("orgHead")
    expect(unit, "the fixture must expose at least one unit").toBeTruthy()

    await openPage(page, `/orghead/units/${unit._id}`)

    const text = await waitForStableMain(page)

    expect(text).toContain("اطلاعات اصلی")
    expect(text).toContain("اطلاعات تماس")
    expect(text, "the detail page must name the unit it shows").toContain(
      unit.name as string,
    )

    await expectHealthyPage(page, health, "orghead unit detail")
    health.stop()
  })

  test("creating a unit without a name is refused", async ({ page }) => {
    await openPage(page, "/orghead/units/add")

    await expect(
      page.getByRole("heading", { level: 1, name: "افزودن واحد" }),
    ).toBeVisible()

    await page.getByRole("button", { name: "ثبت واحد", exact: true }).click()

    await expect(page.getByText("نام واحد الزامی است")).toBeVisible()

    // Validation is client-side only — nothing was created.
    await expect(page).toHaveURL(/\/orghead\/units\/add/)
  })
})

test.describe("Org head — people", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the member list never includes another organisation's users", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/orghead/users")

    await expect(
      page.getByRole("heading", { level: 1, name: "کاربران" }),
    ).toBeVisible()

    // Serialised for the same reason as the unit list above.
    const own = await membersFor("orgHead")
    const all = await membersFor("manager")

    expect(own.length).toBeGreaterThan(0)
    expect(
      all.length,
      "the admin fixture should hold more users than one organisation",
    ).toBeGreaterThan(own.length)

    // The seed gives each organisation a parallel set of staff; a member of the
    // other organisation must never appear in this session's list.
    const foreign = own
      .map((user) => user.email ?? "")
      .filter((email) => email.includes(".b@"))

    expect(foreign, `org head saw users from another organisation`).toEqual([])

    // Counters are org-scoped too: the total must be the scoped list, not the
    // system-wide one the admin sees.
    expect(metricValue(text, "کل کاربران")).toBe(own.length)
    expect(metricValue(text, "کل کاربران")).toBeLessThan(all.length)

    // The rendered rows match the API list one-for-one.
    const rendered = await entityIds(page, "/orghead/users")
    expect(
      rendered.length,
      "rendered member cards must match the scoped API list",
    ).toBe(own.length)

    await expectHealthyPage(page, health, "orghead users")
    health.stop()
  })

  test("searching the member list narrows it to matching people", async ({
    page,
  }) => {
    await openPage(page, "/orghead/users")
    const before = await entityIds(page, "/orghead/users")
    expect(before.length).toBeGreaterThan(1)

    const search = page.getByPlaceholder("جستجوی کاربر...")
    await search.fill("آزمایشگاه")
    await search.press("Enter")

    await expect(page).toHaveURL(/search=/)

    await expect
      .poll(async () => (await entityIds(page, "/orghead/users")).length, {
        message: "search did not narrow the member list",
      })
      .toBeLessThan(before.length)

    // A term that matches nobody must produce the empty state, not the full
    // list — a dropped query parameter is the usual cause of that bug.
    await page.goto("/orghead/users?search=zzzz-no-such-person")
    const empty = await waitForStableMain(page)

    expect(empty).toContain("کاربری یافت نشد")
    expect(await entityIds(page, "/orghead/users")).toEqual([])
  })
})

test.describe("Org head — structure", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the org chart draws every unit in the tree", async ({ page }) => {
    const health = watchPageHealth(page)
    const text = await openPage(page, "/orghead/org-chart")

    await expect(
      page.getByRole("heading", { level: 1, name: /نمودار سازمانی/ }),
    ).toBeVisible()

    const units = await unitsFor("orgHead")
    expect(units.length).toBeGreaterThan(1)

    // Every node of the chart is a unit of this organisation — a missing node
    // means the tree builder dropped a branch.
    for (const unit of units) {
      expect(
        text,
        `org chart is missing ${unit.name ?? unit._id}`,
      ).toContain(unit.name as string)
    }

    expect(text, "the chart should name the organisation").toContain(ALPHA)
    expect(text, "the chart must not mention the other tenant").not.toContain(
      BETA,
    )

    await expectHealthyPage(page, health, "orghead org chart")
    health.stop()
  })

  test("the process list matches the processes this role can read", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await openPage(page, "/orghead/processes")

    const total = await countAs("orgHead", "process")
    const rendered = await entityIds(page, "/orghead/processes")

    expect(rendered.length, "rendered processes must equal process.count").toBe(
      total,
    )

    await expectHealthyPage(page, health, "orghead processes")
    health.stop()
  })

  test("a process detail renders its definition and steps", async ({ page }) => {
    const health = watchPageHealth(page)

    const href = await openFirstDetail(
      page,
      "/orghead/processes",
      /^\/orghead\/processes\/[a-f0-9]{24}$/,
    )

    const text = await waitForStableMain(page)
    expect(text, "process detail should show its definition").toContain(
      "اطلاعات فرآیند",
    )

    // The steps sub-route is part of the same record and must resolve.
    await openPage(page, `${href}/steps`)
    expect(await waitForStableMain(page)).not.toContain("تلاش مجدد")

    await expectHealthyPage(page, health, "orghead process detail")
    health.stop()
  })
})

test.describe("Org head — isolation under load", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("concurrent requests never borrow another tenant's session", async () => {
    // KNOWN ISSUE 18 — the Lesan backend stores the request context in one
    // mutable object (`coreApp.contextFns.getContextModel()`), so when two
    // requests overlap the second overwrites the first's user and body. The
    // observable result is either
    //   a) "Active role not found" — the head's role id checked against the
    //      admin's role list, or
    //   b) a silent scope escalation — the head receives the admin's units,
    //      i.e. both tenants.
    // (b) is the dangerous one, so this test drives many overlapping rounds and
    // asserts no response ever contains a unit outside the caller's own
    // organisation.
    //
    // `test.fail()` marks the test as an expected failure: the day the context
    // becomes per-request this test starts passing and Playwright reports
    // "passed unexpectedly", which is the cue to drop the annotation.
    test.fail()

    const rounds = 25
    const leaks: string[] = []

    for (let round = 0; round < rounds; round += 1) {
      const [head, admin] = await Promise.all([
        unitsFor("orgHead").catch((error: unknown) => ({ error: String(error) })),
        unitsFor("manager").catch((error: unknown) => ({ error: String(error) })),
      ])

      if (Array.isArray(head)) {
        const foreign = head.filter(
          (unit) => (unit.organization?.name ?? "") !== ALPHA,
        )
        if (foreign.length > 0) {
          leaks.push(
            `round ${round}: head saw ${foreign.length} foreign unit(s) — ` +
              foreign
                .map((unit) => `${unit.name}@${unit.organization?.name ?? "?"}`)
                .join(", "),
          )
        }
      } else {
        leaks.push(`round ${round}: head request failed — ${head.error}`)
      }

      // The admin must keep seeing the superset in every round.
      if (!Array.isArray(admin)) {
        leaks.push(`round ${round}: admin request failed — ${admin.error}`)
      }
    }

    expect(leaks, `cross-request context bleed:\n${leaks.join("\n")}`).toEqual([])
  })
})

test.describe("Org head — settings", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("the settings form arrives prefilled with the organisation's data", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await openPage(page, "/orghead/settings")

    await expect(
      page.getByRole("heading", { level: 1, name: "تنظیمات سازمان" }),
    ).toBeVisible()

    // The head may only ever edit their own organisation, so the form must be
    // bound to it before the first keystroke.
    await expect(page.getByLabel("نام سازمان")).toHaveValue(ALPHA)
    await expect(page.getByRole("button", { name: "ذخیره تغییرات" })).toBeEnabled()

    await expectHealthyPage(page, health, "orghead settings")
    health.stop()
  })

  test("the organisation name is required before saving", async ({ page }) => {
    await openPage(page, "/orghead/settings")
    await expect(page.getByLabel("نام سازمان")).toHaveValue(ALPHA)

    await page.getByLabel("نام سازمان").fill("")
    await page.getByRole("button", { name: "ذخیره تغییرات" }).click()

    await expect(page.getByText("نام سازمان الزامی است")).toBeVisible()

    // Nothing was written — the page stays on the form with the field empty.
    await expect(page.getByLabel("نام سازمان")).toHaveValue("")
  })
})

test.describe("Org head — payment tab", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  /**
   * Requests in the head's own organisation that carry a draft (unpaid) payment
   * order — the single source of truth for «نیازمند پرداخت». The card and the
   * list must both agree with this number.
   *
   * Regression guard: the card used to count `stuffStatus:"received"` while the
   * list intersected it with payment orders the org head could not even read
   * (a broken finance scope), so the card showed a number whose link led to an
   * empty list. The fix keys both on `paymentOrderStatus:"draft"`.
   */
  async function needsPaymentCount(): Promise<number> {
    const result = await callAs<{ qty?: number }>("orgHead", {
      service: "main",
      model: "purchasingRequest",
      act: "count",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("orgHead"),
          paymentOrderStatus: "draft",
        },
        get: { qty: 1 },
      },
    })

    if (!result.success) {
      throw new Error(
        `purchasingRequest.count(paymentOrderStatus=draft) failed: ${
          (result.body as { message?: string })?.message ?? "unknown"
        }`,
      )
    }
    return Number((result.body as { qty?: number }).qty ?? 0)
  }

  test("the «نیازمند پرداخت» card matches the list and the API", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    const apiCount = await needsPaymentCount()

    const text = await openPage(page, "/orghead/requests?tab=payment")

    await expect(
      page.getByRole("heading", { level: 1, name: /درخواست/ }),
    ).toBeVisible()

    const cardNumber = metricValue(text, "نیازمند پرداخت")
    expect(
      cardNumber,
      "the «نیازمند پرداخت» card must equal the API draft-payment-order count",
    ).toBe(apiCount)

    const rows = await entityIds(page, "/orghead/requests")
    expect(
      rows.length,
      `the payment list must show ${apiCount} row(s), matching the card`,
    ).toBe(apiCount)

    // When there is nothing to pay, the page must say so instead of a blank
    // shell — and that empty state has to agree with the (zero) card.
    if (apiCount === 0) {
      expect(text).toContain("درخواستی یافت نشد")
    }

    await expectHealthyPage(page, health, "orghead payment tab")
    health.stop()
  })
})
