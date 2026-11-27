import { expect, type Page } from "@playwright/test"

import {
  activeRoleIdFor,
  callAs,
  readPersonaMeta,
  type LesanResponse,
} from "./api"
import type { PersonaKey } from "./personas"
import { waitForStableMain } from "./page-health"

export interface CorrespondenceFixture {
  _id: string
  number?: string
  subject?: string
  status?: string
  direction?: string
  confidentiality?: string
}

export interface CorrespondenceContext {
  organizationId: string
  unitId?: string
  userId: string
}

let sequence = 0

/** Unique prefix so a spec can clean up exactly what it created. */
export function uniqueTag(prefix = "e2e"): string {
  sequence += 1
  return `${prefix}-${Date.now()}-${sequence}`
}

export function correspondenceContext(key: PersonaKey): CorrespondenceContext {
  const meta = readPersonaMeta(key)
  const organizationId = meta.organizations[0]

  if (!organizationId) {
    throw new Error(`Persona "${key}" has no organization membership`)
  }

  return {
    organizationId,
    unitId: meta.units[0],
    userId: meta.userId,
  }
}

interface AddCorrespondenceInput {
  subject: string
  direction?: "incoming" | "outgoing" | "internal"
  status?: "Draft" | "Registered"
  confidentiality?: "Public" | "Internal" | "Confidential" | "Secret"
  priority?: "Low" | "Normal" | "High" | "Urgent"
  content?: string
  keywords?: string[]
  dueDate?: string
  ownerUnitId?: string
  organizationId?: string
  assignedToId?: string
}

export async function createCorrespondence(
  key: PersonaKey,
  input: AddCorrespondenceInput,
): Promise<CorrespondenceFixture> {
  const meta = readPersonaMeta(key)
  const organizationId = input.organizationId ?? meta.organizations[0]
  if (!organizationId) {
    throw new Error(`Persona "${key}" has no organization membership`)
  }
  const context = { organizationId, unitId: meta.units[0], userId: meta.userId }
  const result = await callAs<CorrespondenceFixture>(key, {
    service: "main",
    model: "correspondence",
    act: "add",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        organizationId: context.organizationId,
        direction: input.direction ?? "incoming",
        type: "letter",
        priority: input.priority ?? "Normal",
        confidentiality: input.confidentiality ?? "Internal",
        subject: input.subject,
        summary: "مکاتبه آزمایشی e2e",
        content:
          input.content ??
          `<p>متن آزمایشی ${input.subject}</p><script>alert("xss")</script>`,
        keywords: input.keywords ?? ["e2e"],
        registerNow: (input.status ?? "Draft") === "Registered",
        ...(input.ownerUnitId ? { ownerUnitId: input.ownerUnitId } : {}),
        ...(input.assignedToId ? { assignedToId: input.assignedToId } : {}),
        ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      },
      get: {
        _id: 1,
        number: 1,
        subject: 1,
        status: 1,
        direction: 1,
        confidentiality: 1,
      },
    },
  })

  if (!result.success) {
    throw new Error(
      `correspondence.add failed: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }

  return result.body as CorrespondenceFixture
}

export async function getCorrespondence(
  key: PersonaKey,
  _id: string,
): Promise<CorrespondenceFixture> {
  const result = await callAs<CorrespondenceFixture[]>(key, {
    service: "main",
    model: "correspondence",
    act: "get",
    details: {
      set: { _id, activeRoleId: activeRoleIdFor(key) },
      get: {
        _id: 1,
        number: 1,
        subject: 1,
        status: 1,
        direction: 1,
        confidentiality: 1,
      },
    },
  })

  if (!result.success || !Array.isArray(result.body) || !result.body[0]) {
    throw new Error(`correspondence.get failed for ${_id}`)
  }

  return result.body[0] as CorrespondenceFixture
}

export async function addSignature(
  key: PersonaKey,
  correspondenceId: string,
  userId?: string,
): Promise<void> {
  const meta = readPersonaMeta(key)
  const context = { unitId: meta.units[0], userId: meta.userId }
  const result = await callAs(key, {
    service: "main",
    model: "correspondenceSignature",
    act: "add",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        correspondenceId,
        userId: userId ?? context.userId,
        role: "signer",
        ...(context.unitId ? { unitId: context.unitId } : {}),
      },
      get: { _id: 1, status: 1 },
    },
  })

  if (!result.success) {
    throw new Error(
      `correspondenceSignature.add failed: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }
}

export async function referCorrespondence(
  key: PersonaKey,
  correspondenceId: string,
  toUnitId: string,
  options: { instruction?: string; isBlocking?: boolean } = {},
): Promise<void> {
  const result = await callAs(key, {
    service: "main",
    model: "correspondence",
    act: "refer",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        _id: correspondenceId,
        routings: [
          {
            toUnitId,
            action: "review",
            instruction: options.instruction ?? "بررسی آزمایشی e2e",
            isBlocking: options.isBlocking ?? true,
          },
        ],
      },
      get: { _id: 1, status: 1 },
    },
  })

  if (!result.success) {
    throw new Error(
      `correspondence.refer failed: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }
}

export async function signatureIds(
  key: PersonaKey,
  correspondenceId: string,
): Promise<{ _id: string; status?: string }[]> {
  const result = await callAs<{ _id: string; status?: string }[]>(key, {
    service: "main",
    model: "correspondenceSignature",
    act: "gets",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        correspondenceId,
        page: 1,
        limit: 50,
      },
      get: { _id: 1, status: 1 },
    },
  })

  return result.success && Array.isArray(result.body) ? result.body : []
}

export async function inboxTotal(
  key: PersonaKey,
  filter: "all" | "unread" | "overdue" | "pendingSignature" | "drafts",
): Promise<number> {
  const result = await callAs<{ total?: number }>(key, {
    service: "main",
    model: "correspondence",
    act: "getInbox",
    details: {
      set: { activeRoleId: activeRoleIdFor(key), filter, page: 1, limit: 1 },
      get: { _id: 1, subject: 1, status: 1 },
    },
  })

  if (!result.success) return -1
  return Number((result.body as { total?: number }).total ?? 0)
}

export async function cleanupCorrespondences(
  ids: string[],
  key: PersonaKey = "manager",
): Promise<void> {
  if (ids.length === 0) return
  // Sequential on purpose: the backend shares one request context between
  // overlapping calls (known issue 18), so a concurrent `remove` could be
  // served with another request's `set` and delete the wrong record.
  for (const _id of ids) {
    await callAs(key, {
      service: "main",
      model: "correspondence",
      act: "remove",
      details: {
        set: { _id, hardCascade: true, activeRoleId: activeRoleIdFor(key) },
        get: { _id: 1 },
      },
    }).catch(() => null)
  }
}

export async function cleanupBySearch(
  search: string,
  key: PersonaKey = "manager",
): Promise<void> {
  const result = await callAs<{ _id: string }[]>(key, {
    service: "main",
    model: "correspondence",
    act: "gets",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        search,
        page: 1,
        limit: 100,
      },
      get: { _id: 1 },
    },
  })

  if (!result.success || !Array.isArray(result.body)) return
  await cleanupCorrespondences(
    result.body.map((item) => item._id),
    key,
  )
}

export async function chooseSelect(
  page: Page,
  label: string,
  option: string,
): Promise<void> {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole("option", { name: option, exact: true }).first().click()
}

export async function openCorrespondence(page: Page, path: string): Promise<string> {
  await page.goto(path, { waitUntil: "domcontentloaded" })
  return waitForStableMain(page)
}

/** Clicks an action in the document action bar. */
export async function clickAction(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: label, exact: true }).first().click()
}

export async function expectStatus(page: Page, status: string): Promise<void> {
  await expect(
    page.getByText(status, { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible()
}

export type { LesanResponse }

export async function unitName(key: PersonaKey, unitId: string): Promise<string> {
  const result = await callAs<{ name?: string }[]>(key, {
    service: "main",
    model: "unit",
    act: "get",
    details: {
      set: { _id: unitId, activeRoleId: activeRoleIdFor(key) },
      get: { _id: 1, name: 1 },
    },
  })

  if (!result.success || !Array.isArray(result.body) || !result.body[0]) {
    throw new Error(`unit.get failed for ${unitId}`)
  }

  return result.body[0].name ?? ""
}

export async function chooseSearchSelect(
  page: Page,
  scope: ReturnType<Page["locator"]>,
  placeholder: string,
  query: string,
  optionText: string,
): Promise<void> {
  await scope.getByRole("button", { name: new RegExp(placeholder) }).first().click()
  const popup = page.locator("[cmdk-root]").last()
  await popup.getByPlaceholder("جستجو...").fill(query)
  await popup.getByText(optionText, { exact: false }).first().click()
}

/** Unread notifications for a persona — the number the header bell shows. */
export async function unreadNotificationCount(key: PersonaKey): Promise<number> {
  const result = await callAs<{ qty?: number; count?: number; total?: number }>(key, {
    service: "main",
    model: "correspondenceNotification",
    act: "count",
    details: {
      set: { activeRoleId: activeRoleIdFor(key), unread: true },
    },
  })

  if (!result.success) return -1
  const body = result.body as { qty?: number; count?: number; total?: number }
  return Number(body.qty ?? body.count ?? body.total ?? 0)
}

/** Routing tasks waiting on a persona — what `/correspondence/tasks` renders. */
export async function pendingTaskIds(key: PersonaKey): Promise<string[]> {
  const result = await callAs<{ _id: string }[]>(key, {
    service: "main",
    model: "correspondenceRouting",
    act: "getMyTasks",
    details: {
      set: { activeRoleId: activeRoleIdFor(key) },
    },
  })

  if (!result.success || !Array.isArray(result.body)) return []
  return result.body.map((task) => task._id)
}

/**
 * Replaces a user's feature flags. Requires the manager session, because
 * `user.updateUser` is a Manager/Admin action.
 */
export async function setUserFeatures(
  target: PersonaKey,
  features: string[],
): Promise<void> {
  const meta = readPersonaMeta(target)
  const result = await callAs("manager", {
    service: "main",
    model: "user",
    act: "updateUser",
    details: {
      set: {
        activeRoleId: activeRoleIdFor("manager"),
        _id: meta.userId,
        features: features.map((feature) => ({ feature })),
      },
      get: { _id: 1 },
    },
  })

  if (!result.success) {
    throw new Error(
      `user.updateUser failed for ${target}: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }
}

export interface CorrespondenceStats {
  total?: number
  byStatus?: Record<string, number>
  byDirection?: Record<string, number>
  byType?: Record<string, number>
  byPriority?: Record<string, number>
  byConfidentiality?: Record<string, number>
  overdue?: number
  averageResolutionHours?: number
}

/** `correspondence.getStats` — the numbers the reports page renders. */
export async function correspondenceStats(
  key: PersonaKey,
  organizationId: string,
  range: { fromDate?: string; toDate?: string } = {},
): Promise<CorrespondenceStats> {
  const result = await callAs<CorrespondenceStats>(key, {
    service: "main",
    model: "correspondence",
    act: "getStats",
    details: {
      set: {
        activeRoleId: activeRoleIdFor(key),
        organizationId,
        ...(range.fromDate ? { fromDate: range.fromDate } : {}),
        ...(range.toDate ? { toDate: range.toDate } : {}),
      },
    },
  })

  if (!result.success) {
    throw new Error(
      `correspondence.getStats failed: ${
        (result.body as { message?: string }).message ?? "unknown"
      }`,
    )
  }

  return result.body as CorrespondenceStats
}
