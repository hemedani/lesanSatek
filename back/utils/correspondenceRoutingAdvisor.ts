import { ObjectId } from "lesan";
import type { ActiveRole } from "./authzPolicy.ts";
import type { ScopeUser } from "./readScope.ts";
import {
  getCorrespondenceAIProvider,
  type RoutingSuggestion,
} from "./correspondenceAI.ts";

type DbRecord = Record<string, unknown>;

type FindResult = { toArray: () => Promise<DbRecord[]> };

type DbModel = {
  find: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => FindResult;
  findOne: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => Promise<DbRecord | null>;
  aggregation: (args: {
    pipeline: Record<string, unknown>[];
    projection?: Record<string, unknown>;
  }) => FindResult;
};

type Models = {
  unit: DbModel;
  correspondence: DbModel;
  correspondenceRouting: DbModel;
  correspondenceCategory: DbModel;
};

export type RoutingAdvisorInput = {
  correspondence: Record<string, unknown>;
  organizationId: string;
  activeRole: ActiveRole;
  user: ScopeUser;
  limit?: number;
};

const loadModels = async (): Promise<Models> =>
  await import("../mod.ts") as unknown as Models;

const idOf = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;

  return String(value);
};

const relationId = (
  doc: DbRecord | null | undefined,
  key: string,
): string | null =>
  idOf((doc?.[key] as { _id?: unknown } | null | undefined)?._id);

const toObjectId = (value: unknown): ObjectId | null => {
  const id = idOf(value);
  if (!id) return null;

  try {
    return new ObjectId(id);
  } catch {
    return null;
  }
};

const stringField = (doc: DbRecord, key: string): string =>
  typeof doc[key] === "string" ? doc[key] as string : "";

const arrayStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

const FINANCE_TERMS = [
  "payment",
  "budget",
  "finance",
  "financial",
  "invoice",
  "accounting",
  "پرداخت",
  "بودجه",
  "مالی",
  "حساب",
];

const WAREHOUSE_TERMS = [
  "inventory",
  "warehouse",
  "stock",
  "goods",
  "انبار",
  "موجودی",
  "کالا",
];

const OPEN_ROUTING_STATUSES = ["pending", "in_progress", "overdue"];

const LOGISTICS_TERMS = [
  "delivery",
  "shipping",
  "shipment",
  "logistics",
  "ارسال",
  "حمل",
  "تحویل",
];

const hasAny = (text: string, terms: string[]): boolean =>
  terms.some((term) => text.includes(term));

const semanticUnitLabel = (
  unitType: string,
  flags: {
    finance: boolean;
    warehouse: boolean;
    logistics: boolean;
    general: boolean;
  },
): string | null => {
  if (flags.finance && unitType === "Finance") return "finance unit";
  if (flags.warehouse && unitType === "Warehouse") return "warehouse unit";
  if (flags.logistics && unitType === "Logistics") return "logistics unit";
  if (
    flags.general && (unitType === "General" || unitType === "Administration")
  ) {
    return "general/administration unit";
  }

  return null;
};

const compareUnitNames = (
  left: RoutingSuggestion,
  right: RoutingSuggestion,
  names: Map<string, string>,
): number => {
  const leftName = names.get(left.unitId) ?? "";
  const rightName = names.get(right.unitId) ?? "";

  if (leftName < rightName) return -1;
  if (leftName > rightName) return 1;
  if (left.unitId < right.unitId) return -1;
  if (left.unitId > right.unitId) return 1;

  return 0;
};

const parentByUnitId = async (
  unitModel: DbModel,
  organizationObjectId: ObjectId,
): Promise<Map<string, string>> => {
  const docs = await unitModel.find({
    filters: { "organization._id": organizationObjectId },
  }).toArray();
  const parents = new Map<string, string>();

  for (const doc of docs) {
    const unitId = idOf(doc._id);
    const parentId = relationId(doc, "parentUnit");
    if (unitId && parentId) parents.set(unitId, parentId);
  }

  return parents;
};

const isSenderDescendant = (
  unitId: string,
  senderUnitId: string | null,
  parents: Map<string, string>,
): boolean => {
  if (!senderUnitId) return false;

  const seen = new Set<string>();
  let current = parents.get(unitId) ?? null;

  while (current && !seen.has(current) && seen.size < 64) {
    if (current === senderUnitId) return true;
    seen.add(current);
    current = parents.get(current) ?? null;
  }

  return false;
};

const groupedUnitCounts = async (
  routingModel: DbModel,
  match: Record<string, unknown>,
  unitObjectIds: ObjectId[],
): Promise<Map<string, number>> => {
  if (unitObjectIds.length === 0) return new Map();

  const rows = await routingModel.aggregation({
    pipeline: [
      {
        $match: {
          ...match,
          "toUnit._id": { $in: unitObjectIds },
        },
      },
      { $group: { _id: "$toUnit._id", count: { $sum: 1 } } },
    ],
  }).toArray();
  const counts = new Map<string, number>();

  for (const row of rows) {
    const unitId = idOf(row._id);
    if (unitId) counts.set(unitId, Number(row.count) || 0);
  }

  return counts;
};

const historicalCounts = async (
  models: Models,
  options: {
    organizationObjectId: ObjectId;
    categoryObjectId: ObjectId | null;
    type: string;
    unitObjectIds: ObjectId[];
  },
): Promise<Map<string, number>> => {
  if (!options.categoryObjectId && !options.type) return new Map();

  const match: Record<string, unknown> = {
    "organization._id": options.organizationObjectId,
  };

  if (options.categoryObjectId) {
    match["category._id"] = options.categoryObjectId;
  } else {
    match.type = options.type;
  }

  const correspondenceRows = await models.correspondence.aggregation({
    pipeline: [
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: 100 },
      { $project: { _id: 1 } },
    ],
  }).toArray();
  const correspondenceObjectIds = correspondenceRows
    .map((row) => row._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);

  if (correspondenceObjectIds.length === 0) return new Map();

  return await groupedUnitCounts(
    models.correspondenceRouting,
    {
      "correspondence._id": { $in: correspondenceObjectIds },
      status: { $nin: OPEN_ROUTING_STATUSES },
    },
    options.unitObjectIds,
  );
};

const deterministicSuggestions = async (
  models: Models,
  input: RoutingAdvisorInput,
  units: DbRecord[],
  names: Map<string, string>,
): Promise<RoutingSuggestion[]> => {
  const organizationObjectId = toObjectId(input.organizationId);
  if (!organizationObjectId || units.length === 0) return [];

  const correspondence = input.correspondence;
  const categoryId = relationId(correspondence, "category");
  const categoryObjectId = toObjectId(categoryId);
  const senderUnitId = relationId(correspondence, "senderUnit");
  const type = stringField(correspondence, "type");
  const direction = stringField(correspondence, "direction");
  const text = [
    stringField(correspondence, "subject"),
    stringField(correspondence, "summary"),
    stringField(correspondence, "content"),
    ...arrayStrings(correspondence.keywords),
  ].join(" ").toLowerCase();

  const categoryDoc = categoryObjectId
    ? await models.correspondenceCategory.findOne({
      filters: { _id: categoryObjectId },
    })
    : null;
  const defaultAssigneeUnitId = relationId(categoryDoc, "defaultAssigneeUnit");

  const semanticFlags = {
    finance: hasAny(text, FINANCE_TERMS),
    warehouse: hasAny(text, WAREHOUSE_TERMS),
    logistics: hasAny(text, LOGISTICS_TERMS),
    general: direction === "internal" ||
      ["memorandum", "circular", "notification"].includes(type),
  };

  const unitObjectIds = units
    .map((unitDoc) => toObjectId(unitDoc._id))
    .filter((id): id is ObjectId => id !== null);
  const [historyByUnit, workloadByUnit, parents] = await Promise.all([
    historicalCounts(models, {
      organizationObjectId,
      categoryObjectId,
      type,
      unitObjectIds,
    }),
    groupedUnitCounts(
      models.correspondenceRouting,
      { status: { $in: OPEN_ROUTING_STATUSES } },
      unitObjectIds,
    ),
    parentByUnitId(models.unit, organizationObjectId),
  ]);

  const suggestions: RoutingSuggestion[] = [];

  for (const unitDoc of units) {
    const unitId = idOf(unitDoc._id);
    if (!unitId) continue;

    const unitType = stringField(unitDoc, "type");
    const headId = relationId(unitDoc, "head");
    const historyCount = historyByUnit.get(unitId) ?? 0;
    const openCount = workloadByUnit.get(unitId) ?? 0;
    const inSubtree = isSenderDescendant(unitId, senderUnitId, parents);
    const semantic = semanticUnitLabel(unitType, semanticFlags);
    const reasons: string[] = [];
    let score = 0;

    if (defaultAssigneeUnitId && defaultAssigneeUnitId === unitId) {
      score += 100;
      reasons.push("category default assignee");
    }

    if (semantic) {
      score += 40;
      reasons.push(semantic);
    }

    if (historyCount > 0) {
      score += Math.min(historyCount * 10, 30);
      reasons.push(`+${Math.min(historyCount, 30)} history`);
    }

    if (headId) {
      score += 5;
      reasons.push("unit head");
    }

    if (inSubtree) {
      score += 5;
      reasons.push("sender subtree");
    }

    if (openCount > 0) {
      score -= Math.min(openCount, 20);
      reasons.push(`workload -${Math.min(openCount, 20)}`);
    }

    suggestions.push({
      unitId,
      score,
      reason: reasons.join("; "),
    });
  }

  return suggestions.sort((left, right) =>
    right.score - left.score || compareUnitNames(left, right, names)
  );
};

export const suggestRouting = async (
  input: RoutingAdvisorInput,
): Promise<RoutingSuggestion[]> => {
  const models = await loadModels();
  const organizationObjectId = toObjectId(input.organizationId);
  if (!organizationObjectId) return [];

  const units = await models.unit.find({
    filters: {
      "organization._id": organizationObjectId,
      isActive: true,
    },
  }).toArray();
  if (units.length === 0) return [];

  const names = new Map<string, string>();
  for (const unitDoc of units) {
    const unitId = idOf(unitDoc._id);
    if (!unitId) continue;
    names.set(
      unitId,
      stringField(unitDoc, "name") || stringField(unitDoc, "enName"),
    );
  }

  const limitValue = input.limit ?? 5;
  const limit = Number.isFinite(limitValue)
    ? Math.max(0, Math.floor(limitValue))
    : 5;

  let aiSuggestions: RoutingSuggestion[] = [];

  try {
    aiSuggestions = await getCorrespondenceAIProvider().suggestRouting({
      correspondence: input.correspondence,
      units,
    });
  } catch {
    aiSuggestions = [];
  }

  if (Array.isArray(aiSuggestions) && aiSuggestions.length > 0) {
    const seen = new Set<string>();
    const restricted: RoutingSuggestion[] = [];

    for (const suggestion of aiSuggestions) {
      const unitId = idOf(suggestion?.unitId);
      if (!unitId || !names.has(unitId) || seen.has(unitId)) continue;

      seen.add(unitId);
      restricted.push({
        unitId,
        ...(idOf(suggestion.userId)
          ? { userId: idOf(suggestion.userId) as string }
          : {}),
        score: typeof suggestion.score === "number" &&
            Number.isFinite(suggestion.score)
          ? suggestion.score
          : 0,
        reason: typeof suggestion.reason === "string" ? suggestion.reason : "",
      });
    }

    return restricted
      .sort((left, right) =>
        right.score - left.score || compareUnitNames(left, right, names)
      )
      .slice(0, limit);
  }

  const suggestions = await deterministicSuggestions(
    models,
    input,
    units,
    names,
  );

  return suggestions.slice(0, limit);
};
