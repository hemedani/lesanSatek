/**
 * Correspondence rule engine.
 *
 * Rules are stored per organization, filtered by `trigger` and `isActive`, then
 * sorted by ascending `priority`. Conditions are ANDed; matching rules apply
 * their actions in order. Action failures are collected in `errors` and never
 * escape to callers, so rule automation can never fail the primary action.
 */
import { ObjectId } from "lesan";
import type { ActiveRole } from "./authzPolicy.ts";
import {
  correspondence_priority_array,
  rule_action_type_array,
  rule_condition_field_array,
  rule_condition_operator_array,
  rule_trigger_array,
} from "../models/correspondenceConstants.ts";

export type RuleCondition = {
  field: string;
  operator: string;
  value: string;
  valueType?: string;
};

export type RuleAction = {
  type: string;
  params?: Record<string, unknown>;
};

export type RuleContext = {
  event?: string;
  correspondence: Record<string, unknown>;
  organizationId: string;
  actorUnitId?: string;
  actorUserId?: string;
  links?: { entityType: string; entityId: string }[];
};

export type RuleTrigger = typeof rule_trigger_array[number];

export type RuleActor = {
  activeRole: ActiveRole;
  user: {
    _id?: unknown;
    first_name?: string;
    last_name?: string;
    isGhost?: boolean;
    [key: string]: unknown;
  };
};

export type RuleEvaluationResult = {
  matchedRuleIds: string[];
  appliedActions: string[];
  errors: string[];
  notificationsCreated: number;
};

type Doc = Record<string, unknown>;

type DbModel = {
  find: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
    sort?: Record<string, unknown>;
    skip?: number;
    limit?: number;
  }) => { toArray: () => Promise<Doc[]> };
  findOne: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => Promise<Doc | null>;
  findOneAndUpdate: (args: Record<string, unknown>) => Promise<Doc | null>;
  insertOne: (args: Record<string, unknown>) => Promise<Doc | null>;
  addRelation: (args: Record<string, unknown>) => Promise<unknown>;
};

type DbModels = Record<string, DbModel | undefined>;

const loadModels = async (): Promise<DbModels> =>
  await import("../mod.ts") as unknown as DbModels;

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  return String(value);
};

const toObjectId = (value: unknown): ObjectId | null => {
  const normalized = normalizeId(value);
  if (normalized === null) return null;

  try {
    return new ObjectId(normalized);
  } catch {
    return null;
  }
};

const relationId = (
  value: unknown,
): string | null => {
  if (!value || typeof value !== "object") return null;
  return normalizeId((value as Doc)._id);
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const lower = (value: unknown): string => String(value ?? "").toLowerCase();

const parseList = (value: string): string[] => {
  const trimmed = value.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((entry) => String(entry));
    } catch {
      // fall through to comma parsing
    }
  }

  return trimmed.split(",").map((entry) => entry.trim()).filter(Boolean);
};

const coerceValue = (condition: RuleCondition): unknown => {
  const value = condition.value ?? "";
  switch (condition.valueType) {
    case "number":
      return Number(value);
    case "boolean":
      return value === "true" || value === "1";
    case "date":
      return new Date(value);
    case "array":
      return parseList(value);
    default:
      return value;
  }
};

const fieldValue = (context: RuleContext, field: string): unknown => {
  const correspondence = context.correspondence ?? {};

  switch (field) {
    case "event":
      return context.event;
    case "direction":
    case "type":
    case "priority":
    case "confidentiality":
    case "subject":
    case "content":
    case "summary":
    case "amount":
      return correspondence[field];
    case "keyword":
      return correspondence.keywords;
    case "senderName": {
      const sender = correspondence.sender as Doc | null | undefined;
      const external = sender?.external as Doc | null | undefined;
      if (sender?.kind === "external") return external?.name;

      const createdBy = correspondence.createdBy as Doc | null | undefined;
      const fullName = [createdBy?.first_name, createdBy?.last_name]
        .map((part) => String(part ?? "").trim())
        .filter(Boolean)
        .join(" ");

      return fullName || external?.name || sender?.name;
    }
    case "senderUnitId":
      return relationId(correspondence.senderUnit) ??
        (correspondence.sender as Doc | null | undefined)?.unitId;
    case "organizationId":
      return context.organizationId ??
        relationId(correspondence.organization);
    case "relatedEntityType":
      return context.links?.[0]?.entityType;
    case "relatedEntityId":
      return context.links?.[0]?.entityId;
    case "attachmentCount": {
      const attachments = correspondence.attachments;
      if (Array.isArray(attachments)) return attachments.length;
      return correspondence.attachmentCount;
    }
    default:
      return correspondence[field];
  }
};

const isMissing = (value: unknown): boolean =>
  value === undefined || value === null;

const equalsValue = (actual: unknown, expected: unknown): boolean => {
  if (Array.isArray(actual)) {
    return actual.some((entry) => equalsValue(entry, expected));
  }

  if (actual instanceof Date && expected instanceof Date) {
    return actual.getTime() === expected.getTime();
  }

  if (typeof actual === "number" && !Number.isNaN(actual)) {
    const numeric = typeof expected === "number" ? expected : Number(expected);
    if (!Number.isNaN(numeric)) return actual === numeric;
  }

  return String(actual) === String(expected);
};

const containsValue = (actual: unknown, expected: unknown): boolean => {
  if (Array.isArray(actual)) {
    return actual.some((entry) =>
      lower(entry).includes(lower(expected)) ||
      lower(entry) === lower(expected)
    );
  }

  return lower(actual).includes(lower(expected));
};

const keywordCandidates = (context: RuleContext): string[] => {
  const correspondence = context.correspondence ?? {};
  const keywords = Array.isArray(correspondence.keywords)
    ? correspondence.keywords.map((keyword) => lower(keyword))
    : [];

  return [
    ...keywords,
    lower(correspondence.subject),
    lower(correspondence.content),
  ];
};

const keywordMatches = (
  context: RuleContext,
  expected: unknown,
): boolean => {
  const needle = lower(expected);
  return keywordCandidates(context).some((candidate) =>
    candidate.includes(needle)
  );
};

const keywordStartsWith = (
  context: RuleContext,
  expected: unknown,
): boolean => {
  const needle = lower(expected);
  return keywordCandidates(context).some((candidate) =>
    candidate.startsWith(needle)
  );
};

const keywordEndsWith = (
  context: RuleContext,
  expected: unknown,
): boolean => {
  const needle = lower(expected);
  return keywordCandidates(context).some((candidate) =>
    candidate.endsWith(needle)
  );
};

const numericComparison = (
  actual: unknown,
  expected: unknown,
): number | null => {
  const actualNumber = typeof actual === "number" ? actual : Number(actual);
  const expectedNumber = typeof expected === "number"
    ? expected
    : Number(expected);

  if (
    Number.isFinite(actualNumber) && Number.isFinite(expectedNumber) &&
    actual !== "" && expected !== ""
  ) {
    return actualNumber - expectedNumber;
  }

  const actualDate = actual instanceof Date ? actual : new Date(String(actual));
  const expectedDate = expected instanceof Date
    ? expected
    : new Date(String(expected));

  if (
    !Number.isNaN(actualDate.getTime()) &&
    !Number.isNaN(expectedDate.getTime())
  ) {
    return actualDate.getTime() - expectedDate.getTime();
  }

  return null;
};

const matchesCondition = (
  condition: RuleCondition,
  context: RuleContext,
): boolean => {
  const field = String(condition.field ?? "");
  const operator = String(condition.operator ?? "");
  const actual = fieldValue(context, field);
  const missing = isMissing(actual);

  if (operator === "exists") {
    const expected = coerceValue(condition);
    const shouldExist = Array.isArray(expected)
      ? expected.length > 0
      : Boolean(expected);
    return shouldExist === !missing;
  }

  if (missing) {
    return operator === "not_equals";
  }

  if (field === "keyword" && operator !== "not_equals") {
    switch (operator) {
      case "equals":
      case "contains":
        return keywordMatches(context, coerceValue(condition));
      case "starts_with":
        return keywordStartsWith(context, condition.value ?? "");
      case "ends_with":
        return keywordEndsWith(context, condition.value ?? "");
      case "in":
        return parseList(condition.value ?? "").some((entry) =>
          keywordMatches(context, entry)
        );
      case "regex": {
        try {
          const regex = new RegExp(condition.value ?? "");
          const keywords = Array.isArray(context.correspondence?.keywords)
            ? context.correspondence?.keywords as unknown[]
            : [];
          return keywords.some((keyword) => regex.test(String(keyword))) ||
            regex.test(String(context.correspondence?.subject ?? "")) ||
            regex.test(String(context.correspondence?.content ?? ""));
        } catch {
          return false;
        }
      }
      default:
        break;
    }
  }

  const expected = coerceValue(condition);

  switch (operator) {
    case "equals":
      return equalsValue(actual, expected);
    case "not_equals":
      return !equalsValue(actual, expected);
    case "contains":
      return containsValue(actual, expected);
    case "starts_with":
      return lower(actual).startsWith(lower(expected));
    case "ends_with":
      return lower(actual).endsWith(lower(expected));
    case "in": {
      const values = Array.isArray(expected)
        ? expected
        : parseList(condition.value ?? "");
      return values.some((entry) => equalsValue(actual, entry));
    }
    case "gt": {
      const comparison = numericComparison(actual, expected);
      return comparison !== null && comparison > 0;
    }
    case "lt": {
      const comparison = numericComparison(actual, expected);
      return comparison !== null && comparison < 0;
    }
    case "regex": {
      try {
        const regex = new RegExp(condition.value ?? "");
        if (Array.isArray(actual)) {
          return actual.some((entry) => regex.test(String(entry)));
        }
        return regex.test(String(actual));
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
};

export const evaluateConditions = (
  conditions: RuleCondition[],
  context: RuleContext,
): boolean => {
  if (!Array.isArray(conditions) || conditions.length === 0) return true;

  return conditions.every((condition) => matchesCondition(condition, context));
};

const VALID_OPERATORS = new Set<string>(rule_condition_operator_array);
const VALID_FIELDS = new Set<string>(rule_condition_field_array);
const VALID_ACTION_TYPES = new Set<string>(rule_action_type_array);

export const normalizeRuleConditions = (
  conditions: unknown,
): RuleCondition[] => {
  if (!Array.isArray(conditions)) return [];

  return conditions
    .map((condition) => condition as Doc)
    .filter((condition) => condition && typeof condition === "object")
    .map((condition) => ({
      field: String(condition.field ?? ""),
      operator: String(condition.operator ?? "equals"),
      value: String(condition.value ?? ""),
      valueType: condition.valueType ? String(condition.valueType) : "string",
    }))
    .filter((condition) =>
      VALID_FIELDS.has(condition.field) &&
      VALID_OPERATORS.has(condition.operator)
    );
};

export const normalizeRuleActions = (actions: unknown): RuleAction[] => {
  if (!Array.isArray(actions)) return [];

  return actions
    .map((action) => action as Doc)
    .filter((action) => action && typeof action === "object")
    .map((action) => ({
      type: String(action.type ?? ""),
      ...(action.params && typeof action.params === "object"
        ? { params: action.params as Record<string, unknown> }
        : {}),
    }))
    .filter((action) => VALID_ACTION_TYPES.has(action.type));
};

const isOrganizationTarget = (
  doc: Doc | null,
  organizationId: string,
): boolean =>
  Boolean(doc) &&
  normalizeId((doc?.organization as Doc | null | undefined)?._id) ===
    organizationId;

const userBelongsToOrganization = (
  doc: Doc | null,
  organizationId: string,
): boolean => {
  if (!doc) return false;

  const organizations = Array.isArray(doc.organizations)
    ? doc.organizations as Doc[]
    : [];
  if (
    organizations.some((organization) =>
      normalizeId(organization?._id) === organizationId
    )
  ) {
    return true;
  }

  const units = Array.isArray(doc.units) ? doc.units as Doc[] : [];
  return units.some((unit) =>
    normalizeId((unit.organization as Doc | null | undefined)?._id) ===
      organizationId
  );
};

const requireObjectId = (value: unknown, label: string): ObjectId => {
  const objectId = toObjectId(value);
  if (!objectId) throw new Error(`Invalid or missing ${label}`);
  return objectId;
};

const loadActionTarget = async (
  modelName: string,
  value: unknown,
  organizationId: string,
  label: string,
  scope: "organization" | "user" = "organization",
): Promise<Doc> => {
  const objectId = requireObjectId(value, label);
  const models = await loadModels();
  const model = models[modelName];
  if (!model) throw new Error(`${label} model is unavailable`);

  const projection = scope === "user"
    ? { _id: 1, organizations: { _id: 1 }, units: { organization: { _id: 1 } } }
    : { _id: 1, organization: { _id: 1 }, head: { _id: 1 } };
  const doc = await model.findOne({ filters: { _id: objectId }, projection });

  if (!doc) throw new Error(`${label} not found`);

  const belongs = scope === "user"
    ? userBelongsToOrganization(doc, organizationId)
    : isOrganizationTarget(doc, organizationId);

  if (!belongs) throw new Error(`${label} is outside the organization`);

  return doc;
};

const nextRoutingSequence = async (
  correspondenceObjectId: ObjectId,
): Promise<number> => {
  const models = await loadModels();
  const routingModel = models.correspondenceRouting;
  if (!routingModel) return 1;

  const rows = await routingModel.find({
    filters: { "correspondence._id": correspondenceObjectId },
    projection: { sequence: 1 },
    sort: { sequence: -1 },
    limit: 1,
  }).toArray();

  return rows.length === 0 ? 1 : (Number(rows[0].sequence) || 0) + 1;
};

const nextSignatureOrder = async (
  correspondenceObjectId: ObjectId,
): Promise<number> => {
  const models = await loadModels();
  const signatureModel = models.correspondenceSignature;
  if (!signatureModel) return 1;

  const rows = await signatureModel.find({
    filters: { "correspondence._id": correspondenceObjectId },
    projection: { order: 1 },
    sort: { order: -1 },
    limit: 1,
  }).toArray();

  return rows.length === 0 ? 1 : (Number(rows[0].order) || 0) + 1;
};

const assertTagsExist = async (tagIds: unknown[]): Promise<void> => {
  if (tagIds.length === 0) return;

  const models = await loadModels();
  const tagModel = models.tag;
  if (!tagModel) throw new Error("tag model is unavailable");

  for (const raw of tagIds) {
    const objectId = requireObjectId(raw, "tag id");
    const tag = await tagModel.findOne({
      filters: { _id: objectId },
      projection: { _id: 1 },
    });
    if (!tag) throw new Error("Tag not found");
  }
};

const appendTags = async (
  correspondenceObjectId: ObjectId,
  tagIds: unknown[],
): Promise<void> => {
  const models = await loadModels();
  const correspondence = models.correspondence;
  if (!correspondence) throw new Error("correspondence model is unavailable");

  const existing = await correspondence.findOne({
    filters: { _id: correspondenceObjectId },
    projection: { tags: { _id: 1 } },
  });
  const existingIds = new Set(
    (Array.isArray(existing?.tags) ? existing?.tags as Doc[] : [])
      .map((tag) => normalizeId(tag?._id))
      .filter((id): id is string => id !== null),
  );

  const ids = [...new Set(tagIds.map((id) => normalizeId(id)))]
    .filter((id): id is string => id !== null && !existingIds.has(id))
    .map((id) => toObjectId(id))
    .filter((id): id is ObjectId => id !== null);

  if (ids.length === 0) return;

  await correspondence.addRelation({
    filters: { _id: correspondenceObjectId },
    relations: {
      tags: { _ids: ids, relatedRelations: {} },
    },
  });
};

const notificationBody = (
  correspondence: Doc,
  fallback: string,
): string => {
  const subject = String(correspondence.subject ?? "").trim();
  return subject ? `${fallback}: ${subject}` : fallback;
};

const notificationTitle = (
  rule: Doc,
  correspondence: Doc,
  fallback: string,
): string => {
  const name = String(rule.name ?? "").trim();
  if (name) return name;
  return notificationBody(correspondence, fallback);
};

const logRuleHistoryError = async (
  correspondenceObjectId: ObjectId,
  ruleName: string,
  error: string,
): Promise<void> => {
  const models = await loadModels();
  const correspondence = models.correspondence;
  if (!correspondence) return;

  await correspondence.findOneAndUpdate({
    filter: { _id: correspondenceObjectId },
    update: {
      $push: {
        history: {
          action: "rule_error",
          performed: {
            by: "system",
            name: "Rule engine",
            at: new Date(),
            role: { id: "system", name: "Manager" },
          },
          details: { rule: ruleName, error },
        },
      },
    },
  });
};

const applyAction = async (
  rule: Doc,
  action: RuleAction,
  input: {
    organizationId: string;
    context: RuleContext;
    actor: RuleActor;
    metrics: { notificationsCreated: number };
  },
): Promise<void> => {
  const params = action.params ?? {};
  const correspondence = input.context.correspondence ?? {};
  const correspondenceObjectId = requireObjectId(
    correspondence._id,
    "correspondence id",
  );
  const actorUserId = normalizeId(input.actor.user?._id);

  switch (action.type) {
    case "assign_unit": {
      const unitId = normalizeId(params.unitId);
      await loadActionTarget("unit", unitId, input.organizationId, "unit");

      const unitObjectId = requireObjectId(unitId, "unit id");
      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      await correspondenceModel.addRelation({
        filters: { _id: correspondenceObjectId },
        relations: {
          ownerUnit: {
            _ids: unitObjectId,
            relatedRelations: { ownedCorrespondences: true },
          },
        },
        replace: true,
      });
      return;
    }
    case "assign_user": {
      const userId = normalizeId(params.userId);
      await loadActionTarget(
        "user",
        userId,
        input.organizationId,
        "user",
        "user",
      );

      const userObjectId = requireObjectId(userId, "user id");
      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      await correspondenceModel.addRelation({
        filters: { _id: correspondenceObjectId },
        relations: {
          assignedTo: {
            _ids: userObjectId,
            relatedRelations: { assignedCorrespondences: true },
          },
        },
        replace: true,
      });
      return;
    }
    case "set_priority": {
      const priority = String(params.priority ?? "");
      if (
        !(correspondence_priority_array as readonly string[]).includes(priority)
      ) {
        throw new Error("Invalid priority");
      }

      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      await correspondenceModel.findOneAndUpdate({
        filter: { _id: correspondenceObjectId },
        update: {
          $set: { priority, updatedAt: new Date(), lastActionAt: new Date() },
        },
      });
      return;
    }
    case "set_category": {
      const categoryId = normalizeId(params.categoryId);
      const category = await loadActionTarget(
        "correspondenceCategory",
        categoryId,
        input.organizationId,
        "category",
      );
      if (category.isActive === false) {
        throw new Error("Category is inactive");
      }

      const categoryObjectId = requireObjectId(categoryId, "category id");
      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      await correspondenceModel.addRelation({
        filters: { _id: correspondenceObjectId },
        relations: {
          category: {
            _ids: categoryObjectId,
            relatedRelations: { correspondences: true },
          },
        },
        replace: true,
      });
      return;
    }
    case "add_tag": {
      const rawTags = [
        ...(Array.isArray(params.tagIds) ? params.tagIds : []),
        ...(params.tagId !== undefined ? [params.tagId] : []),
      ];
      await assertTagsExist(rawTags);
      await appendTags(correspondenceObjectId, rawTags);
      return;
    }
    case "link_entity": {
      const entityType = String(params.entityType ?? "");
      const entityId = normalizeId(params.entityId);
      if (!entityType || !entityId) {
        throw new Error("link_entity requires entityType and entityId");
      }

      const { snapshotLinkedEntity } = await import(
        "./correspondenceIntegration.ts"
      );
      const snapshot = await snapshotLinkedEntity(
        entityType as Parameters<typeof snapshotLinkedEntity>[0],
        entityId,
      );

      const models = await loadModels();
      const linkModel = models.correspondenceLink;
      if (!linkModel) throw new Error("correspondenceLink unavailable");

      const createdBy = toObjectId(actorUserId);
      if (!createdBy) throw new Error("link_entity requires an actor user");

      await linkModel.insertOne({
        doc: {
          entityType,
          entityId,
          relation: String(params.relation ?? "reference"),
          autoCreated: true,
          note: params.note,
          snapshot,
        },
        relations: {
          correspondence: {
            _ids: correspondenceObjectId,
            relatedRelations: { links: true },
          },
          createdBy: {
            _ids: createdBy,
            relatedRelations: { createdCorrespondenceLinks: true },
          },
        },
      });
      return;
    }
    case "notify": {
      const { createCorrespondenceNotification } = await import(
        "./correspondenceNotifications.ts"
      );

      const created = await createCorrespondenceNotification({
        userIds: Array.isArray(params.userIds)
          ? params.userIds.map((id) => String(id))
          : undefined,
        unitIds: Array.isArray(params.unitIds)
          ? params.unitIds.map((id) => String(id))
          : undefined,
        correspondenceId: String(correspondence._id),
        title: String(
          params.title ??
            notificationTitle(rule, correspondence, "Correspondence rule"),
        ),
        body: String(
          params.body ??
            notificationBody(correspondence, "Correspondence rule matched"),
        ),
        channel: (params.channel as "in_app" | "email" | "sms" | undefined) ??
          "in_app",
        dedupeKey: params.dedupeKey ? String(params.dedupeKey) : undefined,
        payload: {
          ruleId: normalizeId(rule._id),
          trigger: rule.trigger,
          type: action.type,
        },
      });
      input.metrics.notificationsCreated += created;
      return;
    }
    case "request_approval": {
      const routingModel = (await loadModels()).correspondenceRouting;
      if (!routingModel) throw new Error("routing model unavailable");

      const toUnitId = normalizeId(params.unitId) ??
        relationId(correspondence.ownerUnit ?? correspondence.senderUnit);
      const toUserId = normalizeId(params.userId);
      const fromUnitId = normalizeId(input.context.actorUnitId) ??
        relationId(correspondence.senderUnit) ??
        relationId(correspondence.ownerUnit);
      const fromUserId = normalizeId(input.context.actorUserId) ??
        actorUserId ??
        relationId(correspondence.createdBy);

      if (!toUnitId) throw new Error("request_approval requires a target unit");
      if (!fromUnitId) {
        throw new Error("request_approval requires a source unit");
      }
      if (!fromUserId) {
        throw new Error("request_approval requires a source user");
      }

      await loadActionTarget(
        "unit",
        toUnitId,
        input.organizationId,
        "target unit",
      );

      const relations: Record<string, unknown> = {
        correspondence: {
          _ids: correspondenceObjectId,
          relatedRelations: { routings: true },
        },
        fromUnit: {
          _ids: requireObjectId(fromUnitId, "source unit"),
          relatedRelations: { outgoingRoutings: true },
        },
        fromUser: {
          _ids: requireObjectId(fromUserId, "source user"),
          relatedRelations: { sentRoutings: true },
        },
        toUnit: {
          _ids: requireObjectId(toUnitId, "target unit"),
          relatedRelations: { incomingRoutings: true },
        },
      };

      if (toUserId) {
        relations.toUser = {
          _ids: requireObjectId(toUserId, "target user"),
          relatedRelations: { assignedRoutings: true },
        };
      }

      const dueDateValue = params.dueDate ?? correspondence.dueDate;
      const dueDate = dueDateValue ? new Date(String(dueDateValue)) : undefined;

      const created = await routingModel.insertOne({
        doc: {
          action: "approve",
          status: "pending",
          sequence: await nextRoutingSequence(correspondenceObjectId),
          instruction: params.instruction
            ? String(params.instruction)
            : undefined,
          isBlocking: true,
          isUrgent: correspondence.priority === "Urgent",
          dueDate: dueDate && !Number.isNaN(dueDate.getTime())
            ? dueDate
            : undefined,
        },
        relations,
      });

      if (created?._id) {
        const { notifyRoutingCreated } = await import(
          "./correspondenceNotifications.ts"
        );
        await notifyRoutingCreated(String(created._id));
      }
      return;
    }
    case "request_signature": {
      const signatureModel = (await loadModels()).correspondenceSignature;
      if (!signatureModel) throw new Error("signature model unavailable");

      const userId = normalizeId(params.userId);
      await loadActionTarget(
        "user",
        userId,
        input.organizationId,
        "signer",
        "user",
      );

      const prepared = await signatureModel.insertOne({
        doc: {
          role: String(params.role ?? "signer"),
          status: "pending",
          order: await nextSignatureOrder(correspondenceObjectId),
        },
        relations: {
          correspondence: {
            _ids: correspondenceObjectId,
            relatedRelations: { signatures: true },
          },
          user: {
            _ids: requireObjectId(userId, "signer id"),
            relatedRelations: { correspondenceSignatures: true },
          },
        },
      });

      if (prepared?._id) {
        const { notifySignatureRequested } = await import(
          "./correspondenceNotifications.ts"
        );
        await notifySignatureRequested(String(prepared._id));
      }
      return;
    }
    case "auto_reply": {
      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      const source = await correspondenceModel.findOne({
        filters: { _id: correspondenceObjectId },
      });
      if (!source) throw new Error("correspondence not found");

      const sourceDirection = String(source.direction ?? "incoming");
      const direction = sourceDirection === "incoming"
        ? "outgoing"
        : sourceDirection === "outgoing"
        ? "incoming"
        : "internal";
      const createdById = toObjectId(actorUserId) ??
        toObjectId(relationId(source.createdBy));
      if (!createdById) throw new Error("auto_reply requires a creator");

      const relations: Record<string, unknown> = {
        organization: {
          _ids: requireObjectId(
            relationId(source.organization) ?? input.organizationId,
            "organization",
          ),
          relatedRelations: { correspondences: true },
        },
        createdBy: {
          _ids: createdById,
          relatedRelations: { createdCorrespondences: true },
        },
        replyTo: {
          _ids: correspondenceObjectId,
          relatedRelations: { replies: true },
        },
      };

      const senderUnitId = relationId(source.senderUnit) ??
        relationId(source.ownerUnit);
      if (senderUnitId) {
        relations.senderUnit = {
          _ids: requireObjectId(senderUnitId, "sender unit"),
          relatedRelations: { sentCorrespondences: true },
        };
      }

      const ownerUnitId = relationId(source.ownerUnit) ?? senderUnitId;
      if (ownerUnitId) {
        relations.ownerUnit = {
          _ids: requireObjectId(ownerUnitId, "owner unit"),
          relatedRelations: { ownedCorrespondences: true },
        };
      }

      await correspondenceModel.insertOne({
        doc: {
          direction,
          type: source.type ?? "letter",
          status: "Draft",
          priority: source.priority ?? "Normal",
          confidentiality: source.confidentiality ?? "Internal",
          subject: String(params.subject ?? `Re: ${source.subject ?? ""}`),
          summary: String(
            params.content ?? params.summary ?? "Auto-generated reply draft",
          ),
          content: params.content ? String(params.content) : undefined,
          language: source.language ?? "fa",
          keywords: Array.isArray(source.keywords) ? source.keywords : [],
          sender: {
            kind: "internal",
            unitId: ownerUnitId ?? undefined,
            userId: actorUserId ?? undefined,
          },
          recipients: [],
          threadKey: source.threadKey,
          history: [{
            action: "auto_reply_created",
            performed: {
              by: actorUserId ?? "system",
              name: String(rule.name ?? "Rule engine"),
              at: new Date(),
              role: {
                id: input.actor.activeRole.roleId,
                name: input.actor.activeRole.name,
              },
            },
            details: { ruleId: normalizeId(rule._id) },
          }],
          lastActionAt: new Date(),
        },
        relations,
      });
      return;
    }
    case "archive": {
      const models = await loadModels();
      const correspondenceModel = models.correspondence;
      if (!correspondenceModel) throw new Error("correspondence unavailable");

      const source = await correspondenceModel.findOne({
        filters: { _id: correspondenceObjectId },
      });
      if (!source) throw new Error("correspondence not found");

      const { assertCorrespondenceTransition } = await import(
        "./correspondenceState.ts"
      );
      assertCorrespondenceTransition(
        String(source.status) as Parameters<
          typeof assertCorrespondenceTransition
        >[0],
        "Archived",
        source.direction as Parameters<
          typeof assertCorrespondenceTransition
        >[2],
      );

      const now = new Date();
      await correspondenceModel.findOneAndUpdate({
        filter: { _id: correspondenceObjectId },
        update: {
          $set: {
            status: "Archived",
            archivedAt: now,
            updatedAt: now,
            lastActionAt: now,
          },
        },
      });
      return;
    }
    default:
      throw new Error(`Unsupported rule action: ${action.type}`);
  }
};

const loadRules = async (
  organizationId: string,
  trigger: string,
): Promise<Doc[]> => {
  const models = await loadModels();
  const ruleModel = models.correspondenceRule;
  if (!ruleModel) throw new Error("correspondenceRule model is unavailable");

  const organizationObjectId = toObjectId(organizationId);
  if (!organizationObjectId) throw new Error("Invalid organization id");

  return await ruleModel.find({
    filters: {
      "organization._id": organizationObjectId,
      trigger,
      isActive: true,
    },
    sort: { priority: 1, _id: 1 },
  }).toArray();
};

export const loadActiveRules = loadRules;

export const evaluateCorrespondenceRules = async (input: {
  organizationId: string;
  trigger: RuleTrigger;
  context: RuleContext;
  actor: RuleActor;
}): Promise<RuleEvaluationResult> => {
  const result: RuleEvaluationResult = {
    matchedRuleIds: [],
    appliedActions: [],
    errors: [],
    notificationsCreated: 0,
  };
  const metrics = { notificationsCreated: 0 };

  let rules: Doc[];
  try {
    rules = await loadRules(input.organizationId, input.trigger);
  } catch (error) {
    result.errors.push(errorMessage(error));
    return result;
  }

  for (const rule of rules) {
    const ruleId = normalizeId(rule._id) ?? "";
    const ruleName = String(rule.name ?? ruleId);

    let matched = false;
    try {
      matched = evaluateConditions(
        normalizeRuleConditions(rule.conditions),
        input.context,
      );
    } catch (error) {
      result.errors.push(`${ruleName}: ${errorMessage(error)}`);
      continue;
    }

    if (!matched) continue;

    result.matchedRuleIds.push(ruleId);

    let failed = false;
    for (const action of normalizeRuleActions(rule.actions)) {
      try {
        await applyAction(rule, action, {
          organizationId: input.organizationId,
          context: input.context,
          actor: input.actor,
          metrics,
        });
        result.appliedActions.push(action.type);
      } catch (error) {
        failed = true;
        const message = `${ruleName} (${action.type}): ${errorMessage(error)}`;
        result.errors.push(message);

        try {
          const objectId = toObjectId(input.context.correspondence?._id);
          if (objectId) {
            await logRuleHistoryError(objectId, ruleName, message);
          }
        } catch {
          // History reporting is best-effort only.
        }
      }
    }

    if (rule.stopOnMatch !== false && !failed) break;
  }

  result.notificationsCreated = metrics.notificationsCreated;
  return result;
};
