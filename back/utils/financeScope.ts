import { type Document, ObjectId } from "lesan";
import { type ActiveRole, isScopeBypass } from "./authzPolicy.ts";
import type { ScopeUser } from "./readScope.ts";
import { throwError } from "./throwError.ts";

type UserWithId = ScopeUser & { _id?: unknown };

export type FinanceScopeUnit = {
  type?: unknown;
  organization?: { _id?: unknown } | null;
};

export type FinanceScopeOptions = {
  loadUnit?: (unitId: string) => Promise<FinanceScopeUnit | null>;
};

export type PaymentOrderReadDoc = {
  purchasingRequest?:
    | { _id?: unknown; organization?: { _id?: unknown } | null }
    | null;
  financialUnit?: { _id?: unknown } | null;
};

export type BudgetLineReadDoc = {
  organization?: { _id?: unknown } | null;
  unit?: { _id?: unknown } | null;
};

export type FiscalYearReadDoc = {
  organization?: { _id?: unknown } | null;
};

export type GoodsReceiptReadDoc = {
  purchasingRequest?:
    | { _id?: unknown; organization?: { _id?: unknown } | null }
    | null;
};

export type BudgetLineChildReadDoc = {
  budgetLine?:
    | { _id?: unknown; organization?: { _id?: unknown } | null }
    | null;
};

type CoreAppModule = {
  unit: {
    findOne: (options: Record<string, unknown>) => Promise<unknown>;
  };
};

const CORE_APP_MODULE = "../mod.ts";

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;

  return String(value);
};

const toObjectId = (value: unknown): ObjectId | null => {
  const normalized = normalizeId(value);
  if (!normalized) return null;

  try {
    return new ObjectId(normalized);
  } catch {
    return null;
  }
};

const emptyMatch = (): Document => ({ _id: { $in: [] } });

/**
 * A parent-id loader resolves the ids of a model that carries a *direct*
 * (one-level) `organization` relation, so a child document can be scoped by
 * `parent._id ∈ ids`. This is required because Lesan embeds a single relation as
 * `{ pure fields + _id }` only — a nested relation such as
 * `purchasingRequest.organization._id` is NOT present in the raw document, so an
 * aggregation `$match` on that two-level path silently returns nothing.
 */
export type ParentIdLoader = (organizationId: ObjectId) => Promise<ObjectId[]>;

export type FinanceScopeMatchOptions = {
  loadPurchasingRequestIds?: ParentIdLoader;
  loadBudgetLineIds?: ParentIdLoader;
};

type AggregableModule = {
  purchasingRequest: {
    aggregation: (options: {
      pipeline: Document[];
    }) => { toArray: () => Promise<{ _id?: unknown }[]> };
  };
  budgetLine: {
    aggregation: (options: {
      pipeline: Document[];
    }) => { toArray: () => Promise<{ _id?: unknown }[]> };
  };
};

const idsByOrganization = async (
  model: "purchasingRequest" | "budgetLine",
  organizationId: ObjectId,
): Promise<ObjectId[]> => {
  const mod = await import(CORE_APP_MODULE) as AggregableModule;

  const rows = await mod[model]
    .aggregation({
      pipeline: [
        { $match: { "organization._id": { $in: [organizationId] } } },
        { $project: { _id: 1 } },
      ],
    })
    .toArray();

  return rows
    .map((row) => toObjectId(row?._id))
    .filter((id): id is ObjectId => id !== null);
};

const loadPurchasingRequestIdsForOrg: ParentIdLoader = (organizationId) =>
  idsByOrganization("purchasingRequest", organizationId);

const loadBudgetLineIdsForOrg: ParentIdLoader = (organizationId) =>
  idsByOrganization("budgetLine", organizationId);

/**
 * Resolve the organisation a finance child document belongs to. Lesan does not
 * embed a nested relation (`purchasingRequest.organization`,
 * `budgetLine.organization`) into the raw document, so a single-doc read check
 * must follow the one-level parent id and read *its* organisation instead.
 */
const resolveParentOrganizationId = async (
  model: "purchasingRequest" | "budgetLine",
  parentId: unknown,
): Promise<string | null> => {
  const objectId = toObjectId(parentId);
  if (!objectId) return null;

  const mod = await import(CORE_APP_MODULE) as unknown as {
    [key: string]: {
      findOne: (options: Record<string, unknown>) => Promise<
        { organization?: { _id?: unknown } } | null
      >;
    };
  };

  const parent = await mod[model].findOne({
    filters: { _id: objectId },
    projection: { organization: { _id: 1 } },
  });

  return normalizeId(parent?.organization?._id);
};

const loadUnitFromDb = async (
  unitId: string,
): Promise<FinanceScopeUnit | null> => {
  const objectId = toObjectId(unitId);
  if (!objectId) return null;

  const { unit } = await import(CORE_APP_MODULE) as CoreAppModule;

  return await unit.findOne({
    filters: { _id: objectId },
    projection: { _id: 1, type: 1, organization: { _id: 1 } },
  }) as FinanceScopeUnit | null;
};

const loadUnit = async (
  unitId: string,
  options: FinanceScopeOptions,
): Promise<FinanceScopeUnit | null> => {
  const loader = options.loadUnit ?? loadUnitFromDb;

  try {
    return await loader(unitId);
  } catch {
    return null;
  }
};

const isBypass = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
): boolean => isScopeBypass(activeRole, user);

export const isFinanceUnitHead = async (
  activeRole: ActiveRole,
  options: FinanceScopeOptions = {},
): Promise<boolean> => {
  if (
    activeRole.name !== "UnitHead" ||
    activeRole.scopeType !== "unit" ||
    !activeRole.scopeId
  ) {
    return false;
  }

  if (options.loadUnit) {
    const unitId = normalizeId(activeRole.scopeId);
    if (!unitId) return false;

    const unitDoc = await loadUnit(unitId, options);

    return unitDoc?.type === "Finance";
  }

  const { isFinanceUnitHead: checkFinanceUnitHead } = await import(
    "./checkFinanceUnitAccess.ts"
  );

  return await checkFinanceUnitHead(activeRole);
};

export const unitOrganizationId = async (
  unitId: unknown,
  options: FinanceScopeOptions = {},
): Promise<string | null> => {
  const normalizedUnitId = normalizeId(unitId);
  if (!normalizedUnitId) return null;

  const unitDoc = await loadUnit(normalizedUnitId, options);
  const organizationId = normalizeId(unitDoc?.organization?._id);

  return toObjectId(organizationId) ? organizationId : null;
};

export const activeFinanceOrganizationId = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  options: FinanceScopeOptions = {},
): Promise<string | null> => {
  if (isBypass(activeRole, user)) return null;

  if (activeRole.name === "OrgHead") {
    if (activeRole.scopeType !== "organization") return null;

    const scopeId = normalizeId(activeRole.scopeId);

    return toObjectId(scopeId) ? scopeId : null;
  }

  if (activeRole.name === "UnitHead") {
    if (!(await isFinanceUnitHead(activeRole, options))) return null;

    return await unitOrganizationId(activeRole.scopeId, options);
  }

  return null;
};

export const paymentOrderReadMatch = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
  options: FinanceScopeMatchOptions = {},
): Promise<Document | null> => {
  if (isBypass(activeRole, user)) return null;

  const organizationId = toObjectId(financeOrganizationId);
  if (!organizationId) return emptyMatch();

  const purchasingRequestIds = await (options.loadPurchasingRequestIds ??
    loadPurchasingRequestIdsForOrg)(organizationId);
  const orgClause: Document = {
    "purchasingRequest._id": { $in: purchasingRequestIds },
  };

  if (activeRole.name === "UnitHead") {
    const unitId = toObjectId(activeRole.scopeId);
    if (!unitId) return orgClause;

    return { $or: [orgClause, { "financialUnit._id": { $in: [unitId] } }] };
  }

  return orgClause;
};

const organizationReadMatch = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
  field: string,
): Document | null => {
  if (isBypass(activeRole, user)) return null;

  const organizationId = toObjectId(financeOrganizationId);
  if (!organizationId) return emptyMatch();

  return { [field]: { $in: [organizationId] } };
};

export const budgetLineReadMatch = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
): Document | null =>
  organizationReadMatch(
    activeRole,
    user,
    financeOrganizationId,
    "organization._id",
  );

export const fiscalYearReadMatch = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
): Document | null =>
  organizationReadMatch(
    activeRole,
    user,
    financeOrganizationId,
    "organization._id",
  );

export const budgetEncumbranceReadMatch = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
  options: FinanceScopeMatchOptions = {},
): Promise<Document | null> => {
  if (isBypass(activeRole, user)) return null;

  const organizationId = toObjectId(financeOrganizationId);
  if (!organizationId) return emptyMatch();

  const budgetLineIds = await (options.loadBudgetLineIds ??
    loadBudgetLineIdsForOrg)(organizationId);

  return { "budgetLine._id": { $in: budgetLineIds } };
};

export const budgetAllocationReadMatch = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
  options: FinanceScopeMatchOptions = {},
): Promise<Document | null> => {
  if (isBypass(activeRole, user)) return null;

  const organizationId = toObjectId(financeOrganizationId);
  if (!organizationId) return emptyMatch();

  const budgetLineIds = await (options.loadBudgetLineIds ??
    loadBudgetLineIdsForOrg)(organizationId);

  return { "budgetLine._id": { $in: budgetLineIds } };
};

export const goodsReceiptReadMatch = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  financeOrganizationId: string | null,
  options: FinanceScopeMatchOptions = {},
): Promise<Document | null> => {
  if (isBypass(activeRole, user)) return null;

  const organizationId = toObjectId(financeOrganizationId);
  if (!organizationId) return emptyMatch();

  const purchasingRequestIds = await (options.loadPurchasingRequestIds ??
    loadPurchasingRequestIdsForOrg)(organizationId);
  const orgClause: Document = {
    "purchasingRequest._id": { $in: purchasingRequestIds },
  };

  if (activeRole.name === "UnitHead") {
    const unitId = toObjectId(activeRole.scopeId);
    if (!unitId) return orgClause;

    return { $or: [orgClause, { "receivingUnit._id": { $in: [unitId] } }] };
  }

  return orgClause;
};

export const assertCanReadPaymentOrder = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: PaymentOrderReadDoc | null | undefined,
  financeOrganizationId: string | null,
  options: FinanceScopeOptions = {},
): Promise<void> => {
  if (isBypass(activeRole, user)) return;

  const organizationId = toObjectId(financeOrganizationId);
  const documentOrganizationId = toObjectId(
    doc?.purchasingRequest?.organization?._id ??
      await resolveParentOrganizationId(
        "purchasingRequest",
        doc?.purchasingRequest?._id,
      ),
  );

  if (
    organizationId && documentOrganizationId &&
    organizationId.equals(documentOrganizationId)
  ) {
    return;
  }

  if (
    activeRole.name === "UnitHead" &&
    await isFinanceUnitHead(activeRole, options)
  ) {
    const financeUnitOrganizationId = toObjectId(
      await unitOrganizationId(activeRole.scopeId, options),
    );

    if (
      financeUnitOrganizationId && documentOrganizationId &&
      financeUnitOrganizationId.equals(documentOrganizationId)
    ) {
      return;
    }
  }

  throwError("You cant do this");
};

const assertOrganizationDocument = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  documentOrganizationId: unknown,
  financeOrganizationId: string | null,
): void => {
  if (isBypass(activeRole, user)) return;

  const organizationId = toObjectId(financeOrganizationId);
  const organizationOfDocument = toObjectId(documentOrganizationId);

  if (
    organizationId && organizationOfDocument &&
    organizationId.equals(organizationOfDocument)
  ) {
    return;
  }

  throwError("You cant do this");
};

export const assertCanReadBudgetLine = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: BudgetLineReadDoc | null | undefined,
  financeOrganizationId: string | null,
): void =>
  assertOrganizationDocument(
    activeRole,
    user,
    doc?.organization?._id,
    financeOrganizationId,
  );

export const assertCanReadFiscalYear = (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: FiscalYearReadDoc | null | undefined,
  financeOrganizationId: string | null,
): void =>
  assertOrganizationDocument(
    activeRole,
    user,
    doc?.organization?._id,
    financeOrganizationId,
  );

export const assertCanReadGoodsReceipt = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: GoodsReceiptReadDoc | null | undefined,
  financeOrganizationId: string | null,
): Promise<void> => {
  const documentOrganizationId = doc?.purchasingRequest?.organization?._id ??
    await resolveParentOrganizationId(
      "purchasingRequest",
      doc?.purchasingRequest?._id,
    );
  assertOrganizationDocument(
    activeRole,
    user,
    documentOrganizationId,
    financeOrganizationId,
  );
};

export const assertCanReadBudgetEncumbrance = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: BudgetLineChildReadDoc | null | undefined,
  financeOrganizationId: string | null,
): Promise<void> => {
  const documentOrganizationId = doc?.budgetLine?.organization?._id ??
    await resolveParentOrganizationId("budgetLine", doc?.budgetLine?._id);
  assertOrganizationDocument(
    activeRole,
    user,
    documentOrganizationId,
    financeOrganizationId,
  );
};

export const assertCanReadBudgetAllocation = async (
  activeRole: ActiveRole,
  user: UserWithId | undefined,
  doc: BudgetLineChildReadDoc | null | undefined,
  financeOrganizationId: string | null,
): Promise<void> => {
  const documentOrganizationId = doc?.budgetLine?.organization?._id ??
    await resolveParentOrganizationId("budgetLine", doc?.budgetLine?._id);
  assertOrganizationDocument(
    activeRole,
    user,
    documentOrganizationId,
    financeOrganizationId,
  );
};
