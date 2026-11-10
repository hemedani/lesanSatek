/**
 * Correspondence integration — safe linked-entity reads.
 *
 * Links stored on a correspondence can point at procurement, finance,
 * warehouse, accounting, and organizational documents. This module resolves
 * those links without ever leaking an inaccessible document:
 *
 * - `assertLinkReadAccess` reuses the owning domain's read-scope helpers.
 * - `snapshotLinkedEntity` loads only a curated subset of safe fields.
 * - `loadLinkedContext` returns an inaccessible entry with no `snapshot` or
 *   `live` data when the actor cannot read the linked entity.
 */
import { ObjectId } from "lesan";
import { link_entity_type_array } from "../models/correspondenceConstants.ts";
import type { ActiveRole } from "./authzPolicy.ts";
import { isScopeBypass } from "./authzPolicy.ts";
import type { ScopeUser } from "./readScope.ts";
import { assertCanReadOrganization, assertCanReadUnit } from "./readScope.ts";
import { throwError } from "./throwError.ts";
import {
  activeAccountingOrganizationId,
  assertCanReadAccountingDocument,
} from "./accountingScope.ts";
import {
  assertCanReadBudgetAllocation,
  assertCanReadBudgetEncumbrance,
  assertCanReadBudgetLine,
} from "./financeScope.ts";
import {
  assertCanReadPurchasingRequestAsync,
  loadPurchasingRequestForActor,
} from "../src/purchasingRequest/readScope.ts";
import {
  assertWareModelAccess,
  type WareModelRef,
} from "./checkWareModelAccess.ts";
import {
  type CorrespondenceUser,
  loadCorrespondenceForActor,
} from "../src/correspondence/service.ts";

export type LinkEntityType = (typeof link_entity_type_array)[number];

export type LinkedContextEntry = {
  entityType: string;
  entityId: string;
  relation: string;
  accessible: boolean;
  snapshot?: Record<string, unknown>;
  live?: Record<string, unknown>;
};

export type LinkedContext = {
  links: LinkedContextEntry[];
  summary: Record<string, unknown>;
};

type Doc = Record<string, unknown>;

type DbModel = {
  findOne: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => Promise<Doc | null>;
  find: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => { toArray: () => Promise<Doc[]> };
  countDocument: (args: {
    filter: Record<string, unknown>;
  }) => Promise<number>;
};

type DbModels = Record<string, DbModel | undefined>;

const FORBIDDEN = "You cant do this";
const UNSUPPORTED = "Unsupported entity type";

const MODEL_BY_TYPE: Partial<Record<LinkEntityType, string>> = {
  purchasingRequest: "purchasingRequest",
  purchaseOrderItem: "purchaseOrderItem",
  tender: "tender",
  tenderOffer: "tenderOffer",
  budgetLine: "budgetLine",
  budgetAllocation: "budgetAllocation",
  budgetEncumbrance: "budgetEncumbrance",
  paymentOrder: "paymentOrder",
  goodsReceipt: "goodsReceipt",
  inventory: "inventory",
  stockMovement: "stockMovement",
  consumption: "consumption",
  store: "store",
  wareModel: "wareModel",
  ware: "ware",
  account: "account",
  journalEntry: "journalEntry",
  journalEntryLine: "journalEntryLine",
  costCenter: "costCenter",
  fiscalYear: "fiscalYear",
  unit: "unit",
  user: "user",
  organization: "organization",
};

const SAFE_PROJECTIONS: Partial<
  Record<LinkEntityType, Record<string, unknown>>
> = {
  purchasingRequest: {
    _id: 1,
    status: 1,
    currentStep: 1,
    quantity: 1,
    wareModel: { _id: 1, name: 1 },
    budgetLine: { _id: 1, title: 1 },
    organization: { _id: 1, name: 1 },
  },
  purchaseOrderItem: {
    _id: 1,
    status: 1,
    quantity: 1,
    unitPrice: 1,
    totalPrice: 1,
    wareModelName: 1,
    assignedFrom: { _id: 1, name: 1 },
    purchasingRequest: { _id: 1 },
  },
  tender: {
    _id: 1,
    status: 1,
    deadline: 1,
    title: 1,
    purchasingRequest: { _id: 1 },
  },
  tenderOffer: {
    _id: 1,
    price: 1,
    deliveryTime: 1,
    status: 1,
    store: { _id: 1, name: 1 },
    tender: { _id: 1 },
  },
  budgetLine: {
    _id: 1,
    totalAllocated: 1,
    totalEncumbered: 1,
    totalSpent: 1,
    remainingBudget: 1,
    fiscalYear: { _id: 1, name: 1 },
    organization: { _id: 1, name: 1 },
  },
  budgetAllocation: {
    _id: 1,
    amount: 1,
    description: 1,
    allocatedAt: 1,
    budgetLine: { _id: 1, organization: { _id: 1 } },
  },
  budgetEncumbrance: {
    _id: 1,
    amount: 1,
    status: 1,
    referenceType: 1,
    referenceId: 1,
    budgetLine: { _id: 1, organization: { _id: 1 } },
  },
  paymentOrder: {
    _id: 1,
    title: 1,
    amount: 1,
    status: 1,
    paidAt: 1,
    payTo: { _id: 1, name: 1 },
    purchasingRequest: { _id: 1 },
  },
  goodsReceipt: {
    _id: 1,
    receiptNumber: 1,
    status: 1,
    receivedAt: 1,
    receivingUnit: { _id: 1, name: 1 },
    purchasingRequest: { _id: 1 },
  },
  inventory: {
    _id: 1,
    quantity: 1,
    minQuantity: 1,
    maxQuantity: 1,
    location: 1,
    unit: { _id: 1 },
    wareModel: { _id: 1, name: 1 },
  },
  stockMovement: {
    _id: 1,
    quantity: 1,
    balanceAfter: 1,
    reason: 1,
    createdAt: 1,
    unit: { _id: 1 },
  },
  consumption: {
    _id: 1,
    quantity: 1,
    consumedAt: 1,
    reason: 1,
    consumedFor: 1,
    unit: { _id: 1 },
  },
  wareModel: {
    _id: 1,
    name: 1,
    enName: 1,
    wareType: { _id: 1, name: 1 },
    wareClass: { _id: 1, name: 1 },
    wareGroup: { _id: 1, name: 1 },
  },
  ware: {
    _id: 1,
    name: 1,
    enName: 1,
    brand: 1,
    price: 1,
    wareModel: {
      _id: 1,
      name: 1,
      wareType: { _id: 1, name: 1 },
      wareClass: { _id: 1, name: 1 },
      wareGroup: { _id: 1, name: 1 },
    },
  },
  store: {
    _id: 1,
    name: 1,
    status: 1,
    score: 1,
  },
  unit: {
    _id: 1,
    name: 1,
    enName: 1,
    type: 1,
    organization: { _id: 1 },
  },
  user: {
    _id: 1,
    first_name: 1,
    last_name: 1,
    position: 1,
    organizations: { _id: 1 },
    units: { _id: 1, organization: { _id: 1 } },
  },
  organization: {
    _id: 1,
    name: 1,
    enName: 1,
  },
  account: {
    _id: 1,
    code: 1,
    name: 1,
    accountType: 1,
    isActive: 1,
    organization: { _id: 1 },
  },
  journalEntry: {
    _id: 1,
    entryNumber: 1,
    entryDate: 1,
    status: 1,
    totalDebit: 1,
    totalCredit: 1,
    isBalanced: 1,
    organization: { _id: 1 },
  },
  journalEntryLine: {
    _id: 1,
    debit: 1,
    credit: 1,
    description: 1,
    journalEntry: { _id: 1, organization: { _id: 1 } },
  },
  costCenter: {
    _id: 1,
    code: 1,
    name: 1,
    isActive: 1,
    organization: { _id: 1 },
  },
  fiscalYear: {
    _id: 1,
    name: 1,
    startDate: 1,
    endDate: 1,
    isActive: 1,
    status: 1,
    organization: { _id: 1 },
  },
};

const SAFE_KEYS: Partial<Record<LinkEntityType, string[]>> = {
  purchasingRequest: [
    "status",
    "currentStep",
    "quantity",
    "wareModel",
    "budgetLine",
    "organization",
  ],
  purchaseOrderItem: [
    "status",
    "quantity",
    "unitPrice",
    "totalPrice",
    "wareModelName",
    "assignedFrom",
  ],
  tender: ["status", "deadline", "title", "offerCount"],
  tenderOffer: ["price", "deliveryTime", "status", "store"],
  budgetLine: [
    "totalAllocated",
    "totalEncumbered",
    "totalSpent",
    "remainingBudget",
    "fiscalYear",
    "organization",
  ],
  budgetAllocation: ["amount", "description", "allocatedAt"],
  budgetEncumbrance: ["amount", "status", "referenceType", "referenceId"],
  paymentOrder: ["title", "amount", "status", "paidAt", "payTo"],
  goodsReceipt: [
    "receiptNumber",
    "status",
    "receivedAt",
    "receivingUnit",
  ],
  inventory: [
    "quantity",
    "minQuantity",
    "maxQuantity",
    "location",
    "wareModel",
  ],
  stockMovement: ["quantity", "balanceAfter", "reason", "createdAt"],
  consumption: ["quantity", "consumedAt", "reason", "consumedFor"],
  wareModel: ["name", "enName", "wareType", "wareClass", "wareGroup"],
  ware: ["name", "enName", "brand", "price"],
  store: ["name", "status", "score"],
  unit: ["name", "enName", "type"],
  user: ["first_name", "last_name", "position"],
  organization: ["name", "enName"],
  account: ["code", "name", "isActive"],
  journalEntry: [
    "entryNumber",
    "entryDate",
    "status",
    "totalDebit",
    "totalCredit",
    "isBalanced",
  ],
  journalEntryLine: ["debit", "credit", "description"],
  costCenter: ["code", "name", "isActive"],
  fiscalYear: ["name", "startDate", "endDate", "isActive", "status"],
};

const loadModels = async (): Promise<DbModels> =>
  await import("../mod.ts") as unknown as DbModels;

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

const sameId = (left: unknown, right: unknown): boolean => {
  const leftId = normalizeId(left);
  const rightId = normalizeId(right);

  return leftId !== null && rightId !== null && leftId === rightId;
};

const relationId = (value: unknown): string | null => {
  if (!value || typeof value !== "object") return null;

  return normalizeId((value as Doc)._id);
};

const relationOf = (doc: Doc, field: string): Doc | null => {
  const value = doc[field];

  return value && typeof value === "object" ? value as Doc : null;
};

const requireModel = (models: DbModels, modelName: string): DbModel => {
  const model = models[modelName];
  if (!model) return throwError(UNSUPPORTED);

  return model;
};

const loadRecord = async (
  entityType: LinkEntityType,
  entityId: string,
): Promise<Doc> => {
  const modelName = MODEL_BY_TYPE[entityType];
  const projection = SAFE_PROJECTIONS[entityType];
  if (!modelName || !projection) return throwError(UNSUPPORTED);

  const objectId = toObjectId(entityId);
  if (!objectId) return throwError(FORBIDDEN);

  const model = requireModel(await loadModels(), modelName);
  const doc = await model.findOne({
    filters: { _id: objectId },
    projection,
  });

  if (!doc) return throwError(FORBIDDEN);

  return doc;
};

const assertPurchasingRequestRead = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  requestId: string,
): Promise<void> => {
  const request = await loadPurchasingRequestForActor(
    activeRole,
    user,
    requestId,
  );

  await assertCanReadPurchasingRequestAsync(activeRole, user, request);
};

const assertRelatedPurchasingRequestRead = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  doc: Doc,
): Promise<void> => {
  const requestId = relationId(doc.purchasingRequest);
  if (!requestId) return throwError(FORBIDDEN);

  await assertPurchasingRequestRead(activeRole, user, requestId);
};

const assertTenderOfferRead = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  offer: Doc,
): Promise<void> => {
  const tenderId = relationId(offer.tender);
  if (!tenderId) return throwError(FORBIDDEN);

  const tender = await loadRecord("tender", tenderId);
  await assertRelatedPurchasingRequestRead(activeRole, user, tender);
};

const activeScopeOrganizationId = async (
  activeRole: ActiveRole,
): Promise<string | null> => {
  if (activeRole.scopeType === "organization") {
    return normalizeId(activeRole.scopeId);
  }

  if (activeRole.scopeType === "unit" && activeRole.scopeId) {
    const unitDoc = await loadRecord("unit", activeRole.scopeId);
    return relationId(unitDoc.organization);
  }

  return null;
};

const assertUserRead = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  targetId: string,
): Promise<void> => {
  const target = await loadRecord("user", targetId);

  if (isScopeBypass(activeRole, user)) return;
  if (sameId(target._id, user._id)) return;

  const organizationId = await activeScopeOrganizationId(activeRole);
  if (!organizationId) throwError(FORBIDDEN);

  const inOrganization = ((target.organizations as Doc[] | undefined) ?? [])
    .some((organization) => sameId(organization._id, organizationId));

  if (inOrganization) return;

  const inOrganizationUnit = ((target.units as Doc[] | undefined) ?? []).some((
    unit,
  ) => sameId(relationId(unit.organization), organizationId));

  if (inOrganizationUnit) return;

  throwError(FORBIDDEN);
};

const resolveWareModelRef = async (
  doc: Doc,
): Promise<WareModelRef> => {
  const embedded = relationOf(doc, "wareModel");

  if (
    embedded &&
    (embedded.wareType || embedded.wareClass || embedded.wareGroup)
  ) {
    return embedded as WareModelRef;
  }

  const modelId = relationId(embedded);
  if (!modelId) return throwError(FORBIDDEN);

  return await loadRecord("wareModel", modelId);
};

const countTenderOffers = async (tenderId: string): Promise<number> => {
  const objectId = toObjectId(tenderId);
  if (!objectId) return 0;

  const models = await loadModels();
  const model = models.tenderOffer;
  if (!model) return 0;

  try {
    return await model.countDocument({
      filter: { "tender._id": objectId },
    });
  } catch {
    return 0;
  }
};

const pickSafeFields = (
  doc: Doc,
  keys: readonly string[],
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};

  for (const key of keys) {
    if (doc[key] !== undefined) result[key] = doc[key];
  }

  return result;
};

const safeFieldsFor = async (
  entityType: LinkEntityType,
  doc: Doc,
): Promise<Record<string, unknown>> => {
  const keys = SAFE_KEYS[entityType];
  if (!keys) return throwError(UNSUPPORTED);

  const result = pickSafeFields(doc, keys as string[]);

  if (entityType === "tender") {
    result.offerCount = await countTenderOffers(String(doc._id));
  }

  if (entityType === "account" && doc.accountType !== undefined) {
    result.type = doc.accountType;
  }

  return result;
};

export const assertLinkReadAccess = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  entityType: LinkEntityType,
  entityId: string,
): Promise<void> => {
  if (entityType === "other") throwError(UNSUPPORTED);

  switch (entityType) {
    case "purchasingRequest":
      await assertPurchasingRequestRead(activeRole, user, entityId);
      return;
    case "purchaseOrderItem": {
      const item = await loadRecord(entityType, entityId);
      await assertRelatedPurchasingRequestRead(activeRole, user, item);
      return;
    }
    case "tender": {
      const tender = await loadRecord(entityType, entityId);
      await assertRelatedPurchasingRequestRead(activeRole, user, tender);
      return;
    }
    case "tenderOffer": {
      const offer = await loadRecord(entityType, entityId);
      await assertTenderOfferRead(activeRole, user, offer);
      return;
    }
    case "budgetLine": {
      const doc = await loadRecord(entityType, entityId);
      const financeOrganizationId = await activeAccountingOrganizationId(
        activeRole,
        user,
      );

      assertCanReadBudgetLine(
        activeRole,
        user,
        doc,
        financeOrganizationId,
      );
      return;
    }
    case "budgetAllocation": {
      const doc = await loadRecord(entityType, entityId);
      const financeOrganizationId = await activeAccountingOrganizationId(
        activeRole,
        user,
      );

      assertCanReadBudgetAllocation(
        activeRole,
        user,
        doc,
        financeOrganizationId,
      );
      return;
    }
    case "budgetEncumbrance": {
      const doc = await loadRecord(entityType, entityId);
      const financeOrganizationId = await activeAccountingOrganizationId(
        activeRole,
        user,
      );

      assertCanReadBudgetEncumbrance(
        activeRole,
        user,
        doc,
        financeOrganizationId,
      );
      return;
    }
    case "paymentOrder":
    case "goodsReceipt": {
      const doc = await loadRecord(entityType, entityId);
      await assertRelatedPurchasingRequestRead(activeRole, user, doc);
      return;
    }
    case "inventory":
    case "stockMovement":
    case "consumption": {
      const doc = await loadRecord(entityType, entityId);
      const unitId = relationId(doc.unit);
      if (!unitId) return throwError(FORBIDDEN);

      await assertCanReadUnit(activeRole, user, unitId);
      return;
    }
    case "wareModel": {
      const doc = await loadRecord(entityType, entityId);
      await assertWareModelAccess(user, activeRole, doc as WareModelRef);
      return;
    }
    case "ware": {
      const doc = await loadRecord(entityType, entityId);
      const wareModel = await resolveWareModelRef(doc);

      await assertWareModelAccess(user, activeRole, wareModel);
      return;
    }
    case "store": {
      await loadRecord(entityType, entityId);

      if (isScopeBypass(activeRole, user)) return;
      if (activeRole.name !== "StoreHead") return;
      if (
        activeRole.scopeType === "store" &&
        sameId(activeRole.scopeId, entityId)
      ) {
        return;
      }

      throwError(FORBIDDEN);
      return;
    }
    case "unit":
      await assertCanReadUnit(activeRole, user, entityId);
      return;
    case "user":
      await assertUserRead(activeRole, user, entityId);
      return;
    case "organization":
      await assertCanReadOrganization(activeRole, user, entityId);
      return;
    case "account":
    case "journalEntry":
    case "costCenter":
    case "fiscalYear": {
      const doc = await loadRecord(entityType, entityId);
      const financeOrganizationId = await activeAccountingOrganizationId(
        activeRole,
        user,
      );

      assertCanReadAccountingDocument(
        activeRole,
        user,
        relationId(doc.organization),
        financeOrganizationId,
      );
      return;
    }
    case "journalEntryLine": {
      const doc = await loadRecord(entityType, entityId);
      const entry = relationOf(doc, "journalEntry");
      const financeOrganizationId = await activeAccountingOrganizationId(
        activeRole,
        user,
      );

      assertCanReadAccountingDocument(
        activeRole,
        user,
        relationId(relationOf(entry ?? {}, "organization")),
        financeOrganizationId,
      );
      return;
    }
    default:
      throwError(UNSUPPORTED);
  }
};

export const snapshotLinkedEntity = async (
  entityType: LinkEntityType,
  entityId: string,
): Promise<Record<string, unknown>> => {
  if (entityType === "other") throwError(UNSUPPORTED);

  const doc = await loadRecord(entityType, entityId);

  return await safeFieldsFor(entityType, doc);
};

export const loadLinkedContext = async (
  activeRole: ActiveRole,
  user: ScopeUser,
  correspondenceId: string,
): Promise<LinkedContext> => {
  const correspondence = await loadCorrespondenceForActor(
    { activeRole, user: user as CorrespondenceUser },
    correspondenceId,
  );

  const correspondenceObjectId = toObjectId(correspondence._id);
  if (!correspondenceObjectId) throwError(FORBIDDEN);

  const linkModel = requireModel(await loadModels(), "correspondenceLink");
  const rows = await linkModel.find({
    filters: { "correspondence._id": correspondenceObjectId },
    projection: {
      entityType: 1,
      entityId: 1,
      relation: 1,
      snapshot: 1,
    },
  }).toArray();

  const links: LinkedContextEntry[] = [];
  let accessible = 0;
  let inaccessible = 0;

  for (const row of rows) {
    const entityType = String(row.entityType) as LinkEntityType;
    const entityId = String(row.entityId);
    const relation = String(row.relation);
    const base = { entityType, entityId, relation };

    try {
      await assertLinkReadAccess(activeRole, user, entityType, entityId);

      const live = await snapshotLinkedEntity(entityType, entityId);
      const entry: LinkedContextEntry = {
        ...base,
        accessible: true,
        live,
      };

      const snapshot = row.snapshot;
      if (snapshot && typeof snapshot === "object") {
        entry.snapshot = snapshot as Record<string, unknown>;
      }

      links.push(entry);
      accessible++;
    } catch {
      links.push({ ...base, accessible: false });
      inaccessible++;
    }
  }

  return {
    links,
    summary: {
      total: links.length,
      accessible,
      inaccessible,
    },
  };
};
