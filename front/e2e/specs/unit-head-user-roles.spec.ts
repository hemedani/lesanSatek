import { expect, test } from "@playwright/test"

import {
  activeRoleIdFor,
  callAs,
  readPersonaMeta,
  storageStateFor,
} from "../support/api"

/**
 * UnitHead role-assignment boundaries.
 *
 * The unit head sits one level below the organisation head, and the whole point
 * of the role matrix (`utils/authzPolicy.ts` → `assignableRoles`) is that they
 * cannot climb it. Three things had no coverage:
 *
 *   • A unit head may not create users at all — `addUser` grants access only to
 *     Manager/Admin/OrgHead, so the call is refused in `grantAccess`.
 *   • A unit head may not grant a head role (OrgHead/UnitHead) even to a member
 *     they *are* allowed to manage — the matrix stops at Employee/Ordinary.
 *   • A unit head may not touch a user outside their own unit.
 *
 * All of these are non-mutating: the refusal happens in `grantAccess` or in
 * `assertRolesAssignable`, before any write lands.
 */

const REFUSED = "You cant do this"

interface UserRow {
  _id?: string
}

const messageOf = (body: unknown): string =>
  String((body as { message?: string })?.message ?? "")

interface Outcome {
  success: boolean
  message: string
}

/**
 * Lesan returns an authorisation refusal as HTTP 501, and `callAs` throws on a
 * non-2xx response. These are *expected* refusals, so collapse the throw into an
 * `Outcome` we can assert on.
 */
async function attempt(
  key: Parameters<typeof callAs>[0],
  payload: Record<string, unknown>,
): Promise<Outcome> {
  try {
    const result = await callAs(key, payload)
    return { success: result.success, message: messageOf(result.body) }
  } catch (error) {
    return { success: false, message: String(error) }
  }
}

let identityCounter = 0
function newIdentity() {
  identityCounter += 1
  const stamp = `${Date.now()}${identityCounter}`
  return {
    first_name: "مرز",
    last_name: "واحد",
    email: `e2e-unithead-boundary-${stamp}@lesansatek.com`,
    mobile: `09${stamp.slice(-9)}`,
    password: "password123",
    gender: "Male" as const,
  }
}

/** A user the unit head can manage — `getUsers` is already unit-scoped. */
async function inScopeMember(): Promise<string> {
  const result = await callAs<UserRow[]>("unitHeadWarehouse", {
    service: "main",
    model: "user",
    act: "getUsers",
    details: {
      set: {
        activeRoleId: activeRoleIdFor("unitHeadWarehouse"),
        page: 1,
        limit: 50,
      },
      get: { _id: 1 },
    },
  })

  const user = (result.body as UserRow[])[0]
  if (!user?._id) {
    throw new Error("the warehouse unit must contain at least one member")
  }
  return user._id
}

test.describe("UnitHead — role-assignment boundaries", () => {
  test.use({ storageState: storageStateFor("unitHeadWarehouse") })

  test("a unit head cannot create users at all", async () => {
    const result = await attempt("unitHeadWarehouse", {
      service: "main",
      model: "user",
      act: "addUser",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("unitHeadWarehouse"),
          ...newIdentity(),
          roles: [{ name: "Ordinary" }],
        },
        get: { _id: 1 },
      },
    })

    // `addUser` grants access to Manager/Admin/OrgHead only.
    expect(result.success).toBe(false)
    expect(result.message).toContain(REFUSED)
  })

  test("a unit head cannot grant a head role to one of their own members", async () => {
    const targetId = await inScopeMember()

    for (const name of ["OrgHead", "UnitHead"]) {
      const result = await attempt("unitHeadWarehouse", {
        service: "main",
        model: "user",
        act: "addOrRemoveRoles",
        details: {
          set: {
            activeRoleId: activeRoleIdFor("unitHeadWarehouse"),
            _id: targetId,
            addRoles: [{ name }],
          },
          get: { _id: 1, roles: 1 },
        },
      })

      expect(
        result.success,
        `a unit head must not be able to grant ${name}`,
      ).toBe(false)
      expect(result.message).toContain(REFUSED)
    }
  })

  test("a unit head cannot manage a user outside their unit", async () => {
    // The second tenant's store head is a real user in another organisation and
    // unit; `assertActorCanAccessTarget` rejects the foreign membership.
    const foreignUserId = readPersonaMeta("storeHeadBeta").userId

    const result = await attempt("unitHeadWarehouse", {
      service: "main",
      model: "user",
      act: "addOrRemoveRoles",
      details: {
        set: {
          activeRoleId: activeRoleIdFor("unitHeadWarehouse"),
          _id: foreignUserId,
          addRoles: [{ name: "Employee" }],
        },
        get: { _id: 1, roles: 1 },
      },
    })

    expect(result.success).toBe(false)
    expect(result.message).toContain(REFUSED)
  })
})
