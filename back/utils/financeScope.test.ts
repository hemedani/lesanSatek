import { assertEquals } from "@std/assert";
import { ObjectId } from "lesan";
import type { ActiveRole } from "./authzPolicy.ts";
import {
  activeFinanceOrganizationId,
  assertCanReadBudgetAllocation,
  assertCanReadBudgetEncumbrance,
  assertCanReadBudgetLine,
  assertCanReadFiscalYear,
  assertCanReadGoodsReceipt,
  assertCanReadPaymentOrder,
  budgetAllocationReadMatch,
  budgetEncumbranceReadMatch,
  budgetLineReadMatch,
  type FinanceScopeMatchOptions,
  fiscalYearReadMatch,
  goodsReceiptReadMatch,
  isFinanceUnitHead,
  paymentOrderReadMatch,
} from "./financeScope.ts";

const ORG_OWN = "507f1f77bcf86cd799439001";
const ORG_FOREIGN = "507f1f77bcf86cd799439002";
const UNIT_FINANCE = "507f1f77bcf86cd799439011";
const UNIT_GENERAL = "507f1f77bcf86cd799439012";
const USER_SELF = "507f1f77bcf86cd799439017";
const PR_ONE = "507f1f77bcf86cd799439021";
const PR_TWO = "507f1f77bcf86cd799439022";
const BL_ONE = "507f1f77bcf86cd799439031";

const role = (overrides: Partial<ActiveRole>): ActiveRole => ({
  roleId: "role-1",
  name: "Employee",
  ...overrides,
});

const user = (overrides: Record<string, unknown> = {}) => ({
  _id: USER_SELF,
  isGhost: false,
  units: [],
  ...overrides,
});

// The nested-path matchers resolve the organisation's parent ids first, so the
// tests inject deterministic loaders instead of touching the database.
const matchOptions: FinanceScopeMatchOptions = {
  loadPurchasingRequestIds: () =>
    Promise.resolve([new ObjectId(PR_ONE), new ObjectId(PR_TWO)]),
  loadBudgetLineIds: () => Promise.resolve([new ObjectId(BL_ONE)]),
};

const PR_IDS = [new ObjectId(PR_ONE), new ObjectId(PR_TWO)];
const BL_IDS = [new ObjectId(BL_ONE)];

const expectRejectsWith = async (
  action: Promise<unknown> | (() => unknown),
  message: string,
) => {
  try {
    if (typeof action === "function") {
      await action();
    } else {
      await action;
    }
  } catch (error) {
    assertEquals((error as Error).message, message);
    return;
  }
  throw new Error(`Expected rejection with "${message}"`);
};

const financeUnitLoader = (unitId: string) =>
  Promise.resolve(
    unitId === UNIT_FINANCE
      ? { type: "Finance", organization: { _id: ORG_OWN } }
      : { type: "General", organization: { _id: ORG_OWN } },
  );

Deno.test("Manager, Admin, and Ghost bypass finance read scopes", async () => {
  const normalUser = user();
  const ghost = user({ isGhost: true });

  for (const name of ["Manager", "Admin"] as const) {
    const activeRole = role({ name });
    assertEquals(
      await paymentOrderReadMatch(activeRole, normalUser, null, matchOptions),
      null,
    );
    assertEquals(budgetLineReadMatch(activeRole, normalUser, null), null);
    assertEquals(fiscalYearReadMatch(activeRole, normalUser, null), null);
    assertEquals(
      await budgetEncumbranceReadMatch(
        activeRole,
        normalUser,
        null,
        matchOptions,
      ),
      null,
    );
    assertEquals(
      await budgetAllocationReadMatch(
        activeRole,
        normalUser,
        null,
        matchOptions,
      ),
      null,
    );
    assertEquals(
      await goodsReceiptReadMatch(activeRole, normalUser, null, matchOptions),
      null,
    );
  }

  const ordinary = role({ name: "Ordinary" });
  assertEquals(
    await paymentOrderReadMatch(ordinary, ghost, null, matchOptions),
    null,
  );
  assertEquals(budgetLineReadMatch(ordinary, ghost, null), null);
});

Deno.test("OrgHead matches finance documents in its organization", async () => {
  const activeRole = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });
  const normalUser = user();
  const organizationId = await activeFinanceOrganizationId(
    activeRole,
    normalUser,
  );

  assertEquals(organizationId, ORG_OWN);
  assertEquals(await isFinanceUnitHead(activeRole), false);

  const organizationMatch = {
    "organization._id": { $in: [new ObjectId(ORG_OWN)] },
  };

  // PO/GR are scoped through the organisation's purchasing-request ids (the
  // nested `purchasingRequest.organization._id` path is not embedded, so an
  // aggregation $match on it would return nothing).
  assertEquals(
    await paymentOrderReadMatch(
      activeRole,
      normalUser,
      organizationId,
      matchOptions,
    ),
    { "purchasingRequest._id": { $in: PR_IDS } },
  );
  assertEquals(
    await goodsReceiptReadMatch(
      activeRole,
      normalUser,
      organizationId,
      matchOptions,
    ),
    { "purchasingRequest._id": { $in: PR_IDS } },
  );
  assertEquals(
    budgetLineReadMatch(activeRole, normalUser, organizationId),
    organizationMatch,
  );
  assertEquals(
    fiscalYearReadMatch(activeRole, normalUser, organizationId),
    organizationMatch,
  );
});

Deno.test("OrgHead without an organization scope fails closed", async () => {
  const activeRole = role({
    name: "OrgHead",
    scopeType: "unit",
    scopeId: ORG_OWN,
  });
  const normalUser = user();

  assertEquals(
    await activeFinanceOrganizationId(activeRole, normalUser),
    null,
  );
  assertEquals(
    await paymentOrderReadMatch(activeRole, normalUser, null, matchOptions),
    { _id: { $in: [] } },
  );
});

Deno.test("Finance UnitHead reads its organization and its payment orders", async () => {
  const activeRole = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_FINANCE,
  });
  const normalUser = user();

  assertEquals(
    await isFinanceUnitHead(activeRole, { loadUnit: financeUnitLoader }),
    true,
  );

  const organizationId = await activeFinanceOrganizationId(
    activeRole,
    normalUser,
    { loadUnit: financeUnitLoader },
  );
  assertEquals(organizationId, ORG_OWN);

  assertEquals(
    await paymentOrderReadMatch(
      activeRole,
      normalUser,
      organizationId,
      matchOptions,
    ),
    {
      $or: [
        { "purchasingRequest._id": { $in: PR_IDS } },
        { "financialUnit._id": { $in: [new ObjectId(UNIT_FINANCE)] } },
      ],
    },
  );
  assertEquals(
    budgetLineReadMatch(activeRole, normalUser, organizationId),
    { "organization._id": { $in: [new ObjectId(ORG_OWN)] } },
  );
  assertEquals(
    await budgetEncumbranceReadMatch(
      activeRole,
      normalUser,
      organizationId,
      matchOptions,
    ),
    { "budgetLine._id": { $in: BL_IDS } },
  );
});

Deno.test("Non-finance UnitHead fails closed", async () => {
  const activeRole = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_GENERAL,
  });
  const normalUser = user();

  assertEquals(
    await isFinanceUnitHead(activeRole, { loadUnit: financeUnitLoader }),
    false,
  );
  assertEquals(
    await activeFinanceOrganizationId(activeRole, normalUser, {
      loadUnit: financeUnitLoader,
    }),
    null,
  );
  assertEquals(
    await paymentOrderReadMatch(activeRole, normalUser, null, matchOptions),
    { _id: { $in: [] } },
  );
  assertEquals(
    fiscalYearReadMatch(activeRole, normalUser, null),
    { _id: { $in: [] } },
  );
});

Deno.test("Employee, Ordinary, and StoreHead fail closed", async () => {
  const normalUser = user();

  for (const name of ["Employee", "Ordinary", "StoreHead"] as const) {
    const activeRole = role({ name });

    assertEquals(
      await activeFinanceOrganizationId(activeRole, normalUser),
      null,
    );
    assertEquals(
      await paymentOrderReadMatch(activeRole, normalUser, null, matchOptions),
      { _id: { $in: [] } },
    );
    assertEquals(budgetLineReadMatch(activeRole, normalUser, null), {
      _id: { $in: [] },
    });
    assertEquals(
      await goodsReceiptReadMatch(activeRole, normalUser, null, matchOptions),
      { _id: { $in: [] } },
    );
  }
});

Deno.test("Invalid finance organization ids fail closed", async () => {
  const activeRole = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });
  const normalUser = user();

  assertEquals(
    await paymentOrderReadMatch(
      activeRole,
      normalUser,
      "not-an-id",
      matchOptions,
    ),
    { _id: { $in: [] } },
  );
  assertEquals(budgetLineReadMatch(activeRole, normalUser, ""), {
    _id: { $in: [] },
  });
});

Deno.test("Assert helpers allow own organization and deny foreign documents", async () => {
  const activeRole = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });
  const normalUser = user();
  const organizationId = ORG_OWN;

  await assertCanReadPaymentOrder(
    activeRole,
    normalUser,
    { purchasingRequest: { organization: { _id: ORG_OWN } } },
    organizationId,
  );
  assertCanReadBudgetLine(
    activeRole,
    normalUser,
    { organization: { _id: ORG_OWN } },
    organizationId,
  );
  assertCanReadFiscalYear(
    activeRole,
    normalUser,
    { organization: { _id: ORG_OWN } },
    organizationId,
  );
  await assertCanReadGoodsReceipt(
    activeRole,
    normalUser,
    { purchasingRequest: { organization: { _id: ORG_OWN } } },
    organizationId,
  );
  await assertCanReadBudgetEncumbrance(
    activeRole,
    normalUser,
    { budgetLine: { organization: { _id: ORG_OWN } } },
    organizationId,
  );
  await assertCanReadBudgetAllocation(
    activeRole,
    normalUser,
    { budgetLine: { organization: { _id: ORG_OWN } } },
    organizationId,
  );

  await expectRejectsWith(
    () =>
      assertCanReadPaymentOrder(
        activeRole,
        normalUser,
        { purchasingRequest: { organization: { _id: ORG_FOREIGN } } },
        organizationId,
      ),
    "You cant do this",
  );
  await expectRejectsWith(
    () =>
      assertCanReadBudgetLine(
        activeRole,
        normalUser,
        { organization: { _id: ORG_FOREIGN } },
        organizationId,
      ),
    "You cant do this",
  );
  await expectRejectsWith(
    () =>
      assertCanReadGoodsReceipt(activeRole, normalUser, null, organizationId),
    "You cant do this",
  );
  await expectRejectsWith(
    () =>
      assertCanReadBudgetEncumbrance(
        activeRole,
        normalUser,
        { budgetLine: { organization: { _id: ORG_FOREIGN } } },
        organizationId,
      ),
    "You cant do this",
  );
});

Deno.test("Payment order asserts scope UnitHeads to finance units in their organization", async () => {
  const financeHead = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_FINANCE,
  });
  const generalHead = role({
    name: "UnitHead",
    scopeType: "unit",
    scopeId: UNIT_GENERAL,
  });
  const normalUser = user();
  const options = { loadUnit: financeUnitLoader };

  await assertCanReadPaymentOrder(
    financeHead,
    normalUser,
    { purchasingRequest: { organization: { _id: ORG_OWN } } },
    ORG_OWN,
    options,
  );

  await expectRejectsWith(
    () =>
      assertCanReadPaymentOrder(
        financeHead,
        normalUser,
        {
          purchasingRequest: { organization: { _id: ORG_FOREIGN } },
          financialUnit: { _id: UNIT_FINANCE },
        },
        ORG_OWN,
        options,
      ),
    "You cant do this",
  );

  await expectRejectsWith(
    () =>
      assertCanReadPaymentOrder(
        generalHead,
        normalUser,
        {
          purchasingRequest: { organization: { _id: ORG_OWN } },
          financialUnit: { _id: UNIT_GENERAL },
        },
        null,
        options,
      ),
    "You cant do this",
  );

  await expectRejectsWith(
    () =>
      assertCanReadPaymentOrder(
        financeHead,
        normalUser,
        { financialUnit: { _id: UNIT_FINANCE } },
        ORG_OWN,
        options,
      ),
    "You cant do this",
  );

  await assertCanReadPaymentOrder(
    role({ name: "Manager" }),
    normalUser,
    null,
    null,
  );
});

Deno.test("scoped Ghost roles do not bypass finance read scopes", async () => {
  const ghost = user({ isGhost: true });
  const orgHead = role({
    name: "OrgHead",
    scopeType: "organization",
    scopeId: ORG_OWN,
  });

  assertEquals(
    await paymentOrderReadMatch(orgHead, ghost, ORG_OWN, matchOptions),
    { "purchasingRequest._id": { $in: PR_IDS } },
  );
  assertEquals(
    budgetLineReadMatch(orgHead, ghost, ORG_FOREIGN),
    { "organization._id": { $in: [new ObjectId(ORG_FOREIGN)] } },
  );
});
