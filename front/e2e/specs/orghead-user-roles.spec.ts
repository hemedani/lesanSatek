import { expect, test } from "@playwright/test"

import {
  activeRoleIdFor,
  callAs,
  readPersonaMeta,
  storageStateFor,
} from "../support/api"
import { expectHealthyPage, watchPageHealth } from "../support/page-health"

/**
 * OrgHead role assignment is unit-based.
 *
 * The OrgHead can only grant roles inside their own organization, so the
 * add-role form exposes exactly two choices: the role and one of the
 * organization's units. The scope type ("حوزه دسترسی") and the organization
 * field are derived automatically and must not be rendered.
 */

test.use({ storageState: storageStateFor("orgHead") })

interface UnitRow {
  _id?: string
  name?: string
}

interface UserRow {
  _id?: string
  roles?: { name?: string }[]
}

async function orgUnits(): Promise<string[]> {
  const activeRoleId = activeRoleIdFor("orgHead")
  const result = await callAs<UnitRow[]>("orgHead", {
    service: "main",
    model: "unit",
    act: "gets",
    details: {
      set: { activeRoleId, page: 1, limit: 100 },
      get: { _id: 1, name: 1 },
    },
  })

  return (result.body as UnitRow[]).map((unit) => unit.name || "").filter(Boolean)
}

async function firstUserId(): Promise<string> {
  const activeRoleId = activeRoleIdFor("orgHead")
  const result = await callAs<UserRow[]>("orgHead", {
    service: "main",
    model: "user",
    act: "getUsers",
    details: {
      set: { activeRoleId, page: 1, limit: 50 },
      get: { _id: 1 },
    },
  })

  const user = (result.body as UserRow[])[0]
  if (!user?._id) throw new Error("seed data must contain a user in the OrgHead organization")
  return user._id
}

test.describe("OrgHead — user role assignment", () => {
  test("edit-user form only offers a role and the organization's units", async ({
    page,
  }) => {
    const userId = await firstUserId()
    const units = await orgUnits()
    expect(units.length).toBeGreaterThan(0)

    const health = watchPageHealth(page)
    await page.goto(`/orghead/users/${userId}`)

    await expect(page.getByText("نقش‌ها و دسترسی‌ها")).toBeVisible()

    await expect(page.getByLabel("انتخاب نقش")).toBeVisible()
    await expect(page.getByLabel("انتخاب حوزه دسترسی")).toHaveCount(0)

    await page.getByText("انتخاب واحد سازمانی…", { exact: false }).first().click()

    const options = page.locator("[cmdk-item]")
    await expect(options.first()).toBeVisible()

    const rendered = (await options.allTextContents())
      .map((text) => text.trim())
      .filter(Boolean)

    expect(rendered.sort()).toEqual([...units].sort())

    await expectHealthyPage(page, health, "orghead edit-user roles")
    health.stop()
  })

  test("add-user form hides the scope and organization fields", async ({
    page,
  }) => {
    const health = watchPageHealth(page)
    await page.goto("/orghead/users/add")

    await expect(page.getByText("نقش‌ها", { exact: true }).first()).toBeVisible()

    await expect(page.getByText("حوزه", { exact: true })).toHaveCount(0)
    await expect(page.getByText("سازمان", { exact: true })).toHaveCount(0)
    await expect(page.getByText("واحد سازمانی", { exact: false })).not.toHaveCount(0)

    await expectHealthyPage(page, health, "orghead add-user roles")
    health.stop()
  })
})

/**
 * OrgHead role-assignment boundaries.
 *
 * The two form-render tests above prove the editor *looks* right; these prove it
 * *behaves* right. The policy (per the product owner) is: **an organisation head
 * has full authority over their own organisation** — including designating
 * another `OrgHead` and editing any field of their members — and the *only* walls
 * that remain are the ones that keep them inside their tenant and out of the
 * global roles:
 *
 *   • **Within their own organisation every role is grantable.** An OrgHead may
 *     create a user carrying the `OrgHead` role for their own org (the head is a
 *     replaceable relation; `roles[]` is the source of access truth), add that
 *     role to an existing member, and set any field on a member.
 *   • **The tenant wall holds.** A role scoped to another organisation, or a new
 *     user pinned to a foreign org, must still be refused.
 *   • **Global roles are out of reach.** Manager/Admin are not org matters, so an
 *     OrgHead may not hand them out.
 *
 * The negative cases below are non-mutating: the scope/role checks throw *before*
 * `user.insertOne`, so a refusal writes nothing. The positive cases actually
 * create or modify users, so they are gated behind `E2E_ALLOW_MUTATIONS=1` like
 * the other write-path specs (reseed afterwards).
 */

const ALPHA = "سازمان آلفا"
const BETA = "سازمان بتا"

/** The message the backend raises for every authorisation refusal. */
const REFUSED = "You cant do this"

interface OrgRow {
  _id?: string
  name?: string
}

interface RoleInput {
  name: string
  scopeType?: string
  scopeId?: string
}

const messageOf = (body: unknown): string =>
  String((body as { message?: string })?.message ?? "")

interface Outcome {
  success: boolean
  message: string
  body: unknown
}

/**
 * Lesan answers an authorisation refusal with HTTP 501, and `callAs` throws on a
 * non-2xx response. For the negative cases we want the *reason*, not a thrown
 * error, so this collapses both shapes into one `Outcome`.
 */
async function attempt(
  key: Parameters<typeof callAs>[0],
  payload: Record<string, unknown>,
): Promise<Outcome> {
  try {
    const result = await callAs(key, payload)
    return {
      success: result.success,
      message: result.success ? "" : messageOf(result.body),
      body: result.body,
    }
  } catch (error) {
    return { success: false, message: String(error), body: null }
  }
}

/** Resolves an organisation id by its Persian name, as the system admin. */
async function orgIdByName(name: string): Promise<string> {
  const result = await callAs<OrgRow[]>("manager", {
    service: "main",
    model: "organization",
    act: "gets",
    details: {
      set: { activeRoleId: activeRoleIdFor("manager"), page: 1, limit: 100 },
      get: { _id: 1, name: 1 },
    },
  })

  const org = (result.body as OrgRow[]).find((row) => row.name === name)
  if (!org?._id) {
    throw new Error(`the seed must contain the organisation "${name}"`)
  }
  return org._id
}

/** A member of the head's own organisation who does not already lead it. */
async function anotherOrgMember(): Promise<string> {
  const result = await callAs<UserRow[]>("orgHead", {
    service: "main",
    model: "user",
    act: "getUsers",
    details: {
      set: { activeRoleId: activeRoleIdFor("orgHead"), page: 1, limit: 50 },
      get: { _id: 1, roles: 1 },
    },
  })

  const actorId = readPersonaMeta("orgHead").userId
  // Skip the head themselves and anyone who already carries an OrgHead role —
  // Lesan's role push is not idempotent (`findOneAndUpdate` with a `$not
  // $elemMatch` guard matches 0 docs and raises "can not update this doc"), so
  // re-adding an existing role would fail for reasons unrelated to authority.
  const user = (result.body as UserRow[]).find(
    (row) =>
      row._id &&
      row._id !== actorId &&
      !(row.roles ?? []).some((role) => role.name === "OrgHead"),
  )
  if (!user?._id) {
    throw new Error("the org head's organisation must hold a non-head member")
  }
  return user._id
}

let identityCounter = 0
function newIdentity() {
  identityCounter += 1
  const stamp = `${Date.now()}${identityCounter}`
  return {
    first_name: "مرز",
    last_name: "دسترسی",
    email: `e2e-boundary-${stamp}@lesansatek.com`,
    mobile: `09${stamp.slice(-9)}`,
    password: "password123",
    gender: "Male" as const,
  }
}

function addUserAsOrgHead(
  roles: RoleInput[],
  extra: Record<string, unknown> = {},
): Promise<Outcome> {
  return attempt("orgHead", {
    service: "main",
    model: "user",
    act: "addUser",
    details: {
      set: {
        activeRoleId: activeRoleIdFor("orgHead"),
        ...newIdentity(),
        ...extra,
        roles,
      },
      get: { _id: 1, roles: 1 },
    },
  })
}

test.describe("OrgHead — role-assignment boundaries", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("an OrgHead can create a head for their own organisation", async () => {
    test.skip(
      process.env.E2E_ALLOW_MUTATIONS !== "1",
      "mutating test — run with E2E_ALLOW_MUTATIONS=1",
    )

    const alphaOrgId = await orgIdByName(ALPHA)

    const result = await addUserAsOrgHead([
      { name: "OrgHead", scopeType: "organization", scopeId: alphaOrgId },
    ])

    expect(result.success, result.message).toBe(true)

    const roles = (result.body as { roles?: { name?: string; scopeId?: string }[] })
      .roles
    expect(
      roles?.some(
        (role) =>
          role.name === "OrgHead" &&
          String(role.scopeId) === String(alphaOrgId),
      ),
      "the new user must carry the OrgHead role scoped to the caller's org",
    ).toBe(true)
  })

  test("an OrgHead cannot create a head for another organisation", async () => {
    const betaOrgId = await orgIdByName(BETA)

    const result = await addUserAsOrgHead([
      { name: "OrgHead", scopeType: "organization", scopeId: betaOrgId },
    ])

    expect(result.success).toBe(false)
    expect(result.message).toContain(REFUSED)
  })

  test("an OrgHead cannot hand out a Manager or Admin role", async () => {
    for (const name of ["Manager", "Admin"]) {
      const result = await addUserAsOrgHead([{ name }])

      expect(result.success, `an org head must not grant ${name}`).toBe(false)
      expect(result.message).toContain(REFUSED)
    }
  })

  test("an OrgHead cannot pin a new user to a foreign organisation", async () => {
    const betaOrgId = await orgIdByName(BETA)

    // `authorizeNewUserScope` runs in preAct and rejects an `organizations`
    // value outside the caller's own organisation, before any role logic.
    const result = await addUserAsOrgHead(
      [{ name: "Employee" }],
      { organizations: [betaOrgId] },
    )

    expect(result.success).toBe(false)
    expect(result.message).toContain(REFUSED)
  })

  test("an OrgHead can add the head role to an existing member of their own organisation", async () => {
    test.skip(
      process.env.E2E_ALLOW_MUTATIONS !== "1",
      "mutating test — run with E2E_ALLOW_MUTATIONS=1",
    )

    const alphaOrgId = await orgIdByName(ALPHA)
    const targetId = await anotherOrgMember()

    const result = await attempt("orgHead", {
      service: "main",
      model: "user",
      act: "addOrRemoveRoles",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("orgHead"),
          _id: targetId,
          addRoles: [
            { name: "OrgHead", scopeType: "organization", scopeId: alphaOrgId },
          ],
        },
        get: { _id: 1, roles: 1 },
      },
    })

    expect(result.success, result.message).toBe(true)
  })

  test("an OrgHead cannot edit a user outside their organisation", async () => {
    // The store head of بتا is a real user the org head must not be able to
    // touch — `assertActorCanAccessTarget` rejects the foreign membership.
    const foreignUserId = readPersonaMeta("storeHeadBeta").userId

    const result = await attempt("orgHead", {
      service: "main",
      model: "user",
      act: "addOrRemoveRoles",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("orgHead"),
          _id: foreignUserId,
          addRoles: [{ name: "Employee" }],
        },
        get: { _id: 1, roles: 1 },
      },
    })

    expect(result.success).toBe(false)
    expect(result.message).toContain(REFUSED)
  })

  // ── Positive controls (they write, so they are opt-in) ──────────────────

  test("an OrgHead can still create a plain Employee in their own organisation", async () => {
    test.skip(
      process.env.E2E_ALLOW_MUTATIONS !== "1",
      "mutating test — run with E2E_ALLOW_MUTATIONS=1",
    )

    const result = await addUserAsOrgHead([{ name: "Employee" }])

    expect(result.success, result.message).toBe(true)
  })

  test("a Manager can create a head — the block is actor-scoped, not role-wide", async () => {
    test.skip(
      process.env.E2E_ALLOW_MUTATIONS !== "1",
      "mutating test — run with E2E_ALLOW_MUTATIONS=1",
    )

    const alphaOrgId = await orgIdByName(ALPHA)

    // Manager keeps the same authority it always had — creating a head for any
    // organisation. This is the upper bound of the matrix: Manager and OrgHead
    // can both create a head; the difference is only the tenant scope.
    const result = await callAs("manager", {
      service: "main",
      model: "user",
      act: "addUser",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("manager"),
          ...newIdentity(),
          roles: [
            { name: "OrgHead", scopeType: "organization", scopeId: alphaOrgId },
          ],
        },
        get: { _id: 1, roles: 1 },
      },
    })

    expect(result.success, messageOf(result.body)).toBe(true)
  })
})

/**
 * The add-user form actually creates a head for the caller's own organisation.
 * This is the regression guard for the originally-reported case: an organisation
 * head picking «رئیس سازمان» and submitting must succeed and land on the users
 * list — not be refused. It writes, so it is gated behind `E2E_ALLOW_MUTATIONS`.
 */
test.describe("OrgHead — add-user form creates a head for the own org", () => {
  test.use({ storageState: storageStateFor("orgHead") })

  test("submitting the head role creates the user and returns to the list", async ({
    page,
  }) => {
    test.skip(
      process.env.E2E_ALLOW_MUTATIONS !== "1",
      "mutating test — run with E2E_ALLOW_MUTATIONS=1",
    )

    const health = watchPageHealth(page)
    await page.goto("/orghead/users/add")

    await expect(
      page.getByRole("heading", { level: 1, name: "افزودن کاربر" }),
    ).toBeVisible()

    // Required fields render their label as «نام *», so target by placeholder —
    // the stable, unambiguous accessible handle for each control here.
    await page.getByPlaceholder("مثال: علی").fill("مرز")
    await page.getByPlaceholder("مثال: محمدی").fill("دسترسی")
    await page.getByPlaceholder("example@email.com").fill(newIdentity().email)
    await page.getByPlaceholder("۰۹۱۲۳۴۵۶۷۸۹").fill(newIdentity().mobile)
    await page.getByPlaceholder("حداقل ۶ کاراکتر").fill("password123")

    // The default role row is Ordinary; switch it to the organisation head.
    await page.getByLabel("نقش", { exact: true }).selectOption({
      label: "رئیس سازمان",
    })

    await page.getByRole("button", { name: "ثبت کاربر", exact: true }).click()

    await expect(page.getByText("کاربر با موفقیت ایجاد شد")).toBeVisible()
    await expect(page).toHaveURL(/\/orghead\/users/, { timeout: 30_000 })
    await expectHealthyPage(page, health, "orghead add-user head success")
    health.stop()
  })
})
