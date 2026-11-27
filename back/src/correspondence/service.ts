import { ObjectId } from "lesan";
import {
  correspondence_confidentiality_array,
  correspondence_priority_array,
  correspondence_type_array,
} from "../../models/correspondenceConstants.ts";
import { type ActiveRole, isScopeBypass } from "../../utils/authzPolicy.ts";
import { hasFeature } from "../../utils/checkFeature.ts";
import type { ScopeUser } from "../../utils/readScope.ts";
import { throwError } from "../../utils/throwError.ts";
import {
  assertCorrespondenceTransition,
  canTransition,
  type CorrespondenceStatus,
} from "../../utils/correspondenceState.ts";
import {
  evaluateConditions,
  evaluateCorrespondenceRules,
  normalizeRuleActions,
  normalizeRuleConditions,
  type RuleContext,
  type RuleTrigger,
} from "../../utils/correspondenceRules.ts";
import {
  dispatchNotification,
  notifyRoutingCreated,
  notifySignatureRequested,
  notifyStatusChanged,
} from "../../utils/correspondenceNotifications.ts";
import { runCorrespondenceAutomation } from "../../utils/correspondenceScheduler.ts";
import {
  type ClassificationResult,
  getCorrespondenceAIProvider,
} from "../../utils/correspondenceAI.ts";
import { suggestRouting } from "../../utils/correspondenceRoutingAdvisor.ts";
import {
  assertWareModelAccess,
  type WareModelRef,
} from "../../utils/checkWareModelAccess.ts";
import {
  assertLinkReadAccess,
  type LinkEntityType,
  loadLinkedContext,
  snapshotLinkedEntity,
} from "../../utils/correspondenceIntegration.ts";
import {
  correspondenceConfidentialityFilter,
  correspondenceConfidentialityFilterApplicable,
  correspondenceConfidentialityMatch,
  type CorrespondenceConfidentialityOptions,
  correspondenceReadMatch,
  type CorrespondenceScopeDoc,
  isCorrespondenceParticipant,
} from "./readScope.ts";

export {
  type CorrespondenceConfidentialityOptions,
  type CorrespondenceScopeDoc,
  isCorrespondenceParticipant,
};

export type CorrespondenceUser = ScopeUser & {
  first_name?: string;
  last_name?: string;
  features?: { feature: string }[];
  organizations?: { _id?: unknown }[];
};

export type CorrespondenceActor = {
  activeRole: ActiveRole;
  user: CorrespondenceUser;
};

export type CorrespondenceDirection = "incoming" | "outgoing" | "internal";

export type CorrespondenceHistoryEntry = {
  action: string;
  performed: {
    by: string;
    name: string;
    at: Date;
    role: {
      id: string;
      name: string;
      scopeType?: string;
      scopeId?: string;
    };
  };
  unit?: { _id: string; name: string };
  details?: Record<string, unknown>;
};

export type CorrespondenceRelationInput = {
  organizationId: string;
  direction: CorrespondenceDirection;
  type?: string;
  priority?: string;
  confidentiality?: string;
  subject: string;
  summary?: string;
  content?: string;
  language?: string;
  keywords?: string[];
  sender?: Record<string, unknown>;
  recipients?: Record<string, unknown>[];
  senderUnitId?: string;
  ownerUnitId?: string;
  assignedToId?: string;
  categoryId?: string;
  templateId?: string;
  replyToId?: string;
  threadKey?: string;
  attachmentIds?: string[];
  tagIds?: string[];
  referenceNumber?: string;
  dueDate?: Date | string;
  registerNow?: boolean;
  number?: string;
  registeredAt?: Date | string;
  get?: Record<string, unknown>;
};

export type CorrespondenceFilter = {
  page?: number;
  limit?: number;
  skip?: number;
  search?: string;
  status?: string | string[];
  direction?: string;
  type?: string;
  priority?: string;
  confidentiality?: string;
  categoryId?: string;
  ownerUnitId?: string;
  assignedToId?: string;
  organizationId?: string;
  fromDate?: Date | string;
  toDate?: Date | string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  get?: Record<string, unknown>;
};

export type UpdateCorrespondenceInput = {
  _id: string;
  get?: Record<string, unknown>;
  [key: string]: unknown;
};

export type UpdateCorrespondenceRelationsInput = {
  _id: string;
  get?: Record<string, unknown>;
  attachmentIds?: string[];
  tagIds?: string[];
  categoryId?: string | null;
  templateId?: string | null;
  replyToId?: string | null;
};

export type RemoveCorrespondenceInput = {
  _id: string;
  hardCascade?: boolean;
};

type DbModel = {
  findOne: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
  }) => Promise<Record<string, unknown> | null>;
  find: (args: {
    filters: Record<string, unknown>;
    projection?: Record<string, unknown>;
    sort?: Record<string, unknown>;
    skip?: number;
    limit?: number;
  }) => { toArray: () => Promise<Record<string, unknown>[]> };
  countDocument: (args: {
    filter: Record<string, unknown>;
  }) => Promise<number>;
  aggregation: (args: {
    pipeline: Record<string, unknown>[];
    projection?: Record<string, unknown>;
  }) => { toArray: () => Promise<Record<string, unknown>[]> };
  insertOne: (
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown> | null>;
  findOneAndUpdate: (
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown> | null>;
  addRelation: (args: Record<string, unknown>) => Promise<unknown>;
  deleteOne: (args: Record<string, unknown>) => Promise<unknown>;
};

type DbModels = {
  correspondence: DbModel;
  correspondenceCategory: DbModel;
  correspondenceTemplate: DbModel;
  correspondenceSignature: DbModel;
  correspondenceRouting: DbModel;
  correspondenceLink: DbModel;
  correspondenceRule: DbModel;
  correspondenceNotification: DbModel;
  purchasingRequest: DbModel;
  wareModel: DbModel;
  organization: DbModel;
  unit: DbModel;
  user: DbModel;
};

const loadModels = async (): Promise<DbModels> =>
  await import("../../mod.ts") as unknown as DbModels;

const MUTABLE_CORRESPONDENCE_FIELDS = new Set([
  "type",
  "priority",
  "confidentiality",
  "subject",
  "summary",
  "content",
  "language",
  "keywords",
  "sender",
  "recipients",
  "referenceNumber",
  "dueDate",
  "threadKey",
]);

const dedupe = (ids: string[]): string[] => [...new Set(ids)];

const toObjectId = (value: unknown): ObjectId | null => {
  const normalized = normalizeId(value);
  if (normalized === null) return null;

  try {
    return new ObjectId(normalized);
  } catch {
    return null;
  }
};

const toDate = (value: unknown): Date | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const stripUndefined = (
  value: Record<string, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  );

const isDuplicateKeyError = (error: unknown): boolean => {
  const code = (error as { code?: number } | null)?.code;
  if (code === 11000 || code === 11001) return true;

  const message = (error as { message?: string } | null)?.message ?? "";
  return message.includes("E11000") ||
    message.toLowerCase().includes("duplicate key");
};

const buildCorrespondenceHistoryEntry = (
  actor: CorrespondenceActor,
  action: string,
  options: {
    unit?: { _id?: unknown; name?: unknown } | null;
    details?: Record<string, unknown>;
  } = {},
): CorrespondenceHistoryEntry => {
  const { activeRole, user } = actor;
  const name = [user.first_name, user.last_name]
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .trim();

  const entry: CorrespondenceHistoryEntry = {
    action,
    performed: {
      by: normalizeId(user._id) ?? "",
      name,
      at: new Date(),
      role: {
        id: activeRole.roleId,
        name: activeRole.name,
        ...(activeRole.scopeType
          ? { scopeType: String(activeRole.scopeType) }
          : {}),
        ...(activeRole.scopeId ? { scopeId: String(activeRole.scopeId) } : {}),
      },
    },
  };

  if (options.unit) {
    entry.unit = {
      _id: normalizeId(options.unit._id) ?? "",
      name: options.unit.name === undefined || options.unit.name === null
        ? ""
        : String(options.unit.name),
    };
  }

  if (options.details) entry.details = options.details;

  return entry;
};

export { buildCorrespondenceHistoryEntry };

const loadUnit = async (
  unitId: string,
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(unitId);
  if (!objectId) return null;

  const { unit } = await loadModels();
  return await unit.findOne({ filters: { _id: objectId } });
};

const assertUnitsBelongToOrganization = async (
  organizationId: string,
  unitIds: string[],
): Promise<void> => {
  for (const unitId of unitIds) {
    const unitDoc = await loadUnit(unitId);

    if (
      !unitDoc ||
      normalizeId((unitDoc.organization as { _id?: unknown } | null)?._id) !==
        organizationId
    ) {
      throwError(FORBIDDEN);
    }
  }
};

const assertUserBelongsToOrganization = async (
  userId: string,
  organizationId: string,
): Promise<void> => {
  const objectId = toObjectId(userId);
  if (!objectId) throwError(FORBIDDEN);

  const { user } = await loadModels();
  const target = await user.findOne({
    filters: { _id: objectId },
    projection: {
      organizations: { _id: 1 },
      units: { _id: 1, organization: { _id: 1 } },
    },
  }) as {
    organizations?: { _id?: unknown }[];
    units?: { organization?: { _id?: unknown } | null }[];
  } | null;

  if (!target) return throwError(FORBIDDEN);

  const organizationIds = new Set<string>();

  for (const organization of target.organizations ?? []) {
    const id = normalizeId(organization?._id);
    if (id !== null) organizationIds.add(id);
  }

  for (const unit of target.units ?? []) {
    const id = normalizeId(unit?.organization?._id);
    if (id !== null) organizationIds.add(id);
  }

  if (!organizationIds.has(organizationId)) throwError(FORBIDDEN);
};

const assertRelationTargetBelongsToOrganization = async (
  model: DbModel,
  targetId: string,
  organizationId: string,
): Promise<void> => {
  const objectId = toObjectId(targetId);
  if (!objectId) throwError(FORBIDDEN);

  const target = await model.findOne({
    filters: { _id: objectId },
    projection: { _id: 1, organization: { _id: 1 } },
  }) as { organization?: { _id?: unknown } | null } | null;

  if (!target || normalizeId(target.organization?._id) !== organizationId) {
    throwError(FORBIDDEN);
  }
};

export const assertCanCreateCorrespondence = async (
  actor: CorrespondenceActor,
  organizationId: string,
  senderUnitId?: string | null,
  ownerUnitId?: string | null,
): Promise<void> => {
  const { activeRole, user } = actor;
  const organizationIdValue = normalizeId(organizationId);
  const organizationObjectId = toObjectId(organizationId);

  if (!organizationIdValue || !organizationObjectId) {
    return throwError(FORBIDDEN);
  }

  const { organization } = await loadModels();
  const organizationDoc = await organization.findOne({
    filters: { _id: organizationObjectId },
    projection: { _id: 1 },
  });

  if (!organizationDoc) throwError(FORBIDDEN);

  const unitIds = dedupe(
    [senderUnitId, ownerUnitId]
      .map((unitId) => normalizeId(unitId))
      .filter((unitId): unitId is string => unitId !== null),
  );

  if (isScopeBypass(activeRole, user)) {
    await assertUnitsBelongToOrganization(organizationIdValue, unitIds);
    return;
  }

  switch (activeRole.name) {
    case "OrgHead": {
      if (
        activeRole.scopeType === "organization" &&
        normalizeId(activeRole.scopeId) === organizationIdValue
      ) {
        await assertUnitsBelongToOrganization(organizationIdValue, unitIds);
        return;
      }
      break;
    }
    case "UnitHead": {
      const scopeId = normalizeId(activeRole.scopeId);
      if (activeRole.scopeType !== "unit" || scopeId === null) break;
      if (unitIds.length === 0) break;

      let allowed = true;
      for (const unitId of unitIds) {
        const unitDoc = await loadUnit(unitId);
        if (
          !unitDoc ||
          normalizeId(
              (unitDoc.organization as { _id?: unknown } | null)?._id,
            ) !==
            organizationIdValue ||
          !embeddedUnitMatchesScope(unitDoc, scopeId)
        ) {
          allowed = false;
          break;
        }
      }

      if (allowed) return;
      break;
    }
    case "Employee": {
      if (!userHasManageFeature(activeRole, user)) break;
      if (!userOrganizationIds(user).includes(organizationIdValue)) break;

      let allowed = true;
      for (const unitId of unitIds) {
        const unitDoc = await loadUnit(unitId);
        if (
          !unitDoc ||
          normalizeId(
              (unitDoc.organization as { _id?: unknown } | null)?._id,
            ) !==
            organizationIdValue ||
          !unitIsWithinUserUnits(user, unitDoc)
        ) {
          allowed = false;
          break;
        }
      }

      if (allowed) return;
      break;
    }
    default:
      break;
  }

  throwError(FORBIDDEN);
};

const assertManualNumberAvailable = async (
  organizationId: string,
  number: string,
): Promise<void> => {
  const organizationObjectId = toObjectId(organizationId);
  if (!organizationObjectId) return throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  const existing = await correspondence.findOne({
    filters: { "organization._id": organizationObjectId, number },
    projection: { _id: 1 },
  });

  if (existing) {
    throwError("Correspondence number already exists for this organization");
  }
};

const buildRelations = async (
  actor: CorrespondenceActor,
  input: CorrespondenceRelationInput,
): Promise<Record<string, unknown>> => {
  const organizationObjectId = toObjectId(input.organizationId);
  const createdByObjectId = toObjectId(actor.user._id);

  if (!organizationObjectId || !createdByObjectId) throwError(FORBIDDEN);

  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  const relations: Record<string, unknown> = {
    organization: {
      _ids: organizationObjectId,
      relatedRelations: { correspondences: true },
    },
    createdBy: {
      _ids: createdByObjectId,
      relatedRelations: { createdCorrespondences: true },
    },
  };

  const singleRelations: [
    string | undefined,
    string,
    string,
  ][] = [
    [input.senderUnitId, "senderUnit", "sentCorrespondences"],
    [input.ownerUnitId, "ownerUnit", "ownedCorrespondences"],
    [input.assignedToId, "assignedTo", "assignedCorrespondences"],
    [input.categoryId, "category", "correspondences"],
    [input.templateId, "template", "correspondences"],
    [input.replyToId, "replyTo", "replies"],
  ];

  const models = await loadModels();

  for (const [id, relation, reverse] of singleRelations) {
    const idValue = normalizeId(id);
    if (idValue === null) continue;

    const objectId = toObjectId(idValue);
    if (!objectId) return throwError(FORBIDDEN);

    switch (relation) {
      case "senderUnit":
      case "ownerUnit":
        await assertUnitsBelongToOrganization(organizationId, [idValue]);
        break;
      case "assignedTo":
        await assertUserBelongsToOrganization(idValue, organizationId);
        break;
      case "category":
        await assertRelationTargetBelongsToOrganization(
          models.correspondenceCategory,
          idValue,
          organizationId,
        );
        break;
      case "template":
        await assertRelationTargetBelongsToOrganization(
          models.correspondenceTemplate,
          idValue,
          organizationId,
        );
        break;
      case "replyTo":
        await assertRelationTargetBelongsToOrganization(
          models.correspondence,
          idValue,
          organizationId,
        );
        break;
      default:
        break;
    }

    relations[relation] = {
      _ids: objectId,
      relatedRelations: { [reverse]: true },
    };
  }

  if (input.attachmentIds?.length) {
    relations.attachments = {
      _ids: input.attachmentIds
        .map((id) => toObjectId(id))
        .filter((id): id is ObjectId => id !== null),
      relatedRelations: {},
    };
  }

  if (input.tagIds?.length) {
    relations.tags = {
      _ids: input.tagIds
        .map((id) => toObjectId(id))
        .filter((id): id is ObjectId => id !== null),
      relatedRelations: {},
    };
  }

  return relations;
};

export const createCorrespondence = async (
  actor: CorrespondenceActor,
  input: CorrespondenceRelationInput,
): Promise<Record<string, unknown> | null> => {
  await assertCanCreateCorrespondence(
    actor,
    input.organizationId,
    input.senderUnitId,
    input.ownerUnitId,
  );

  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  const now = new Date();
  const status = input.registerNow ? "Registered" : "Draft";
  if (input.registerNow) {
    assertCorrespondenceTransition("Draft", "Registered", input.direction);
  }

  const manualNumber = input.number?.trim();
  if (manualNumber) {
    await assertManualNumberAvailable(organizationId, manualNumber);
  }

  const registeredAt = toDate(input.registeredAt);
  let number = manualNumber || undefined;

  if (input.registerNow && !number) {
    const { nextCorrespondenceNumber } = await import(
      "../../utils/correspondenceNumbering.ts"
    );
    const allocated = await nextCorrespondenceNumber({
      organizationId,
      direction: input.direction,
      date: registeredAt ?? now,
    });
    number = allocated.number;
  }

  const senderUnitDoc = input.senderUnitId
    ? await loadUnit(input.senderUnitId)
    : null;

  const history: CorrespondenceHistoryEntry[] = [
    buildCorrespondenceHistoryEntry(actor, "created", {
      unit: senderUnitDoc
        ? { _id: senderUnitDoc._id, name: senderUnitDoc.name }
        : input.senderUnitId
        ? { _id: input.senderUnitId, name: "" }
        : null,
    }),
  ];

  if (input.registerNow) {
    history.push(
      buildCorrespondenceHistoryEntry(actor, "registered", {
        details: number ? { number } : undefined,
      }),
    );
  }

  const sender = input.sender ?? {
    kind: "internal",
    unitId: input.senderUnitId,
    userId: normalizeId(actor.user._id) ?? undefined,
  };

  const doc = stripUndefined({
    direction: input.direction,
    type: input.type ?? "letter",
    status,
    priority: input.priority ?? "Normal",
    confidentiality: input.confidentiality ?? "Internal",
    subject: input.subject,
    summary: input.summary,
    content: input.content,
    language: input.language ?? "fa",
    keywords: input.keywords ?? [],
    sender,
    recipients: input.recipients ?? [],
    number,
    referenceNumber: input.referenceNumber,
    registeredAt: input.registerNow ? registeredAt ?? now : registeredAt,
    dueDate: toDate(input.dueDate),
    threadKey: input.threadKey,
    history,
    lastActionAt: now,
  });

  const relations = await buildRelations(actor, input);
  const { correspondence } = await loadModels();

  let created: Record<string, unknown> | null;
  try {
    created = await correspondence.insertOne({
      doc,
      relations,
      ...(input.get ? { projection: input.get } : {}),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return throwError(
        "Correspondence number already exists for this organization",
      );
    }
    throw error;
  }

  try {
    const createdId = normalizeId(created?._id);
    const fullDocument = createdId
      ? await correspondence.findOne({
        filters: { _id: toObjectId(createdId) ?? undefined },
      })
      : null;
    const ruleCorrespondence = (fullDocument ?? created ?? {
      ...doc,
      _id: undefined,
    }) as Record<string, unknown>;

    await evaluateCorrespondenceRules({
      organizationId,
      trigger: "on_create",
      context: {
        correspondence: ruleCorrespondence,
        organizationId,
        actorUserId: normalizeId(actor.user._id) ?? undefined,
        actorUnitId: normalizeId(input.senderUnitId) ?? undefined,
      },
      actor,
    });
  } catch {
    // Rules must never fail document creation.
  }

  if (!created?._id) return created;

  return await correspondence.findOne({
    filters: { _id: created._id as ObjectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const loadCorrespondenceForActor = async (
  actor: CorrespondenceActor,
  id: string,
  projection?: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const { activeRole, user } = actor;
  const objectId = toObjectId(id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  const doc = await correspondence.findOne({ filters: { _id: objectId } });

  if (!doc) return throwError(FORBIDDEN);

  const readMatch = await correspondenceReadMatch(activeRole, user);

  if (readMatch !== null) {
    const readable = await correspondence.findOne({
      filters: { $and: [{ _id: objectId }, readMatch] },
      projection: { _id: 1 },
    });

    if (!readable) throwError(FORBIDDEN);
  }

  await assertCorrespondenceConfidentiality(
    activeRole,
    user,
    doc as CorrespondenceScopeDoc,
  );

  if (!projection) return doc;

  const projected = await correspondence.findOne({
    filters: { _id: objectId },
    projection,
  });

  return projected ?? doc;
};

const replyDirectionFor = (
  direction: unknown,
): CorrespondenceDirection => {
  switch (direction) {
    case "incoming":
      return "outgoing";
    case "outgoing":
    case "internal":
      return "internal";
    default:
      return "internal";
  }
};

const replySubjectFor = (
  originalSubject: unknown,
  providedSubject: string | undefined,
): string => {
  if (providedSubject !== undefined) return providedSubject;

  const subject = typeof originalSubject === "string" ? originalSubject : "";
  return /^re:\s*/i.test(subject) ? subject : `Re: ${subject}`;
};

export const replyToCorrespondence = async (
  actor: CorrespondenceActor,
  input: ReplyCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const original = await loadCorrespondenceForActor(actor, input._id);

  const status = String(original.status ?? "");
  if (status === "Archived" || status === "Cancelled") {
    return throwError(
      "Cannot reply to archived or cancelled correspondence",
    );
  }

  const organizationId = normalizeId(
    (original.organization as { _id?: unknown } | null)?._id,
  );
  const originalId = normalizeId(original._id);
  if (!organizationId || !originalId) return throwError(FORBIDDEN);

  const originalOwnerUnitId = relationIdOf(original, "ownerUnit");
  const originalSenderUnitId = relationIdOf(original, "senderUnit");
  const fallbackUnitId = userUnitIds(actor.user)[0] ?? undefined;
  const senderUnitId = originalOwnerUnitId ?? originalSenderUnitId ??
    fallbackUnitId;
  const ownerUnitId = originalOwnerUnitId ?? originalSenderUnitId ??
    fallbackUnitId;

  await assertCanCreateCorrespondence(
    actor,
    organizationId,
    senderUnitId,
    ownerUnitId,
  );

  const originalThreadKey = normalizeId(original.threadKey);
  const threadKey = originalThreadKey ?? originalId;

  const { correspondence } = await loadModels();

  if (!originalThreadKey) {
    const originalObjectId = toObjectId(originalId);
    if (!originalObjectId) return throwError(FORBIDDEN);

    await correspondence.findOneAndUpdate({
      filter: {
        _id: originalObjectId,
        $or: [
          { threadKey: { $exists: false } },
          { threadKey: null },
          { threadKey: "" },
        ],
      },
      update: { $set: { threadKey: originalId } },
    });
  }

  const reply = await createCorrespondence(actor, {
    organizationId,
    direction: replyDirectionFor(original.direction),
    type: typeof original.type === "string" ? original.type : undefined,
    priority: typeof original.priority === "string"
      ? original.priority
      : undefined,
    confidentiality: typeof original.confidentiality === "string"
      ? original.confidentiality
      : undefined,
    subject: replySubjectFor(original.subject, input.subject),
    content: input.content,
    senderUnitId,
    ownerUnitId,
    assignedToId: relationIdOf(original, "assignedTo") ?? undefined,
    categoryId: relationIdOf(original, "category") ?? undefined,
    templateId: relationIdOf(original, "template") ?? undefined,
    replyToId: originalId,
    threadKey,
    attachmentIds: input.attachmentIds,
  });

  const replyId = normalizeId(reply?._id);
  if (!replyId) return reply;
  if (!toObjectId(replyId)) return throwError(FORBIDDEN);

  return await loadCorrespondenceForActor(actor, replyId, input.get);
};

export const getCorrespondenceById = async (
  actor: CorrespondenceActor,
  id: string,
  projection?: Record<string, unknown>,
): Promise<Record<string, unknown>> =>
  await loadCorrespondenceForActor(actor, id, projection);

const CORRESPONDENCE_CONFIDENTIALITY_LOADERS:
  CorrespondenceConfidentialityOptions = {
    loadUnitHead: async (unitId: string): Promise<string | null> => {
      const objectId = toObjectId(unitId);
      if (!objectId) return null;

      const { unit } = await loadModels();
      const row = await unit.findOne({
        filters: { _id: objectId },
        projection: { _id: 1, head: 1 },
      });

      return normalizeId(
        (row?.head as { _id?: unknown } | undefined)?._id,
      );
    },
    loadHeadedUnitIds: async (userId: string): Promise<string[]> => {
      const objectId = toObjectId(userId);
      if (!objectId) return [];

      const { unit } = await loadModels();
      const rows = await unit.find({
        filters: { "head._id": objectId },
        projection: { _id: 1 },
      }).toArray();

      return dedupe(
        rows
          .map((row) => normalizeId(row._id))
          .filter((id): id is string => id !== null),
      );
    },
  };

const MAX_SEARCH_LENGTH = 200;

const CORRESPONDENCE_SORT_FIELDS = new Set([
  "createdAt",
  "updatedAt",
  "registeredAt",
  "dueDate",
  "priority",
  "status",
  "subject",
  "number",
  "_id",
]);

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildSearchCondition = (
  search: string | undefined,
): Record<string, unknown> | null => {
  if (!search) return null;

  const term = search.trim().slice(0, MAX_SEARCH_LENGTH);
  if (!term) return null;

  const pattern = escapeRegex(term);
  const anchoredPattern = `^${pattern}`;

  // NOTE: case-insensitive regexes (including the anchored `number` /
  // `referenceNumber` clauses) generally cannot use a standard B-tree index
  // because of the "i" option, so these clauses still perform collection
  // scans. A case-insensitive index or normalized lowercase field would be
  // required to make them index-backed.
  return {
    $or: [
      { subject: { $regex: pattern, $options: "i" } },
      { summary: { $regex: pattern, $options: "i" } },
      { content: { $regex: pattern, $options: "i" } },
      { keywords: { $regex: pattern, $options: "i" } },
      { referenceNumber: { $regex: anchoredPattern, $options: "i" } },
      { number: { $regex: anchoredPattern, $options: "i" } },
    ],
  };
};

const clampListPagination = (
  filter: CorrespondenceFilter,
): { limit: number; skip: number } => {
  const rawLimit = filter.limit ?? 50;
  const rawPage = filter.page ?? 1;
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(1, Math.floor(rawLimit)), 100)
    : 50;
  const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
  const skip = filter.skip === undefined
    ? limit * (page - 1)
    : Number.isFinite(filter.skip)
    ? Math.max(0, Math.floor(filter.skip))
    : 0;

  return { limit, skip };
};

const resolveCorrespondenceSort = (
  filter: CorrespondenceFilter,
): Record<string, unknown> => {
  const sortField = filter.sortBy &&
      CORRESPONDENCE_SORT_FIELDS.has(filter.sortBy)
    ? filter.sortBy
    : "createdAt";
  const sortDirection = filter.sortOrder === "asc" ? 1 : -1;

  return { [sortField]: sortDirection, _id: sortDirection };
};

const buildFilterConditions = (
  filter: CorrespondenceFilter,
): Record<string, unknown>[] => {
  const conditions: Record<string, unknown>[] = [];

  const searchCondition = buildSearchCondition(filter.search);
  if (searchCondition !== null) conditions.push(searchCondition);

  if (filter.status !== undefined) {
    conditions.push({
      status: Array.isArray(filter.status)
        ? { $in: filter.status }
        : filter.status,
    });
  }

  for (
    const field of ["direction", "type", "priority", "confidentiality"] as const
  ) {
    const value = filter[field];
    if (value) conditions.push({ [field]: value });
  }

  const relationFilters: [string | undefined, string][] = [
    [filter.categoryId, "category._id"],
    [filter.ownerUnitId, "ownerUnit._id"],
    [filter.assignedToId, "assignedTo._id"],
    [filter.organizationId, "organization._id"],
  ];

  for (const [id, field] of relationFilters) {
    const objectId = toObjectId(id);
    if (objectId) conditions.push({ [field]: objectId });
  }

  const fromDate = toDate(filter.fromDate);
  const toDateValue = toDate(filter.toDate);
  if (fromDate || toDateValue) {
    conditions.push({
      createdAt: {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDateValue ? { $lte: toDateValue } : {}),
      },
    });
  }

  return conditions;
};

type VisibleCorrespondenceMatch = {
  match: Record<string, unknown>;
  confidentialityAtDb: boolean;
};

const buildVisibleCorrespondenceMatch = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceFilter,
): Promise<VisibleCorrespondenceMatch> => {
  const { activeRole, user } = actor;
  const readMatch = await correspondenceReadMatch(activeRole, user);
  const conditions = buildFilterConditions(filter);

  if (readMatch !== null) conditions.unshift(readMatch);

  const confidentialityAtDb = correspondenceConfidentialityFilterApplicable(
    activeRole,
    user,
  );
  if (confidentialityAtDb) {
    const confidentialityMatch = await correspondenceConfidentialityFilter(
      activeRole,
      user,
      CORRESPONDENCE_CONFIDENTIALITY_LOADERS,
    );
    if (confidentialityMatch !== null) conditions.push(confidentialityMatch);
  }

  return { match: combineConditions(conditions), confidentialityAtDb };
};

const applyInMemoryConfidentiality = async (
  actor: CorrespondenceActor,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> => {
  const visible: Record<string, unknown>[] = [];

  for (const row of rows) {
    if (
      await correspondenceConfidentialityMatch(
        actor.activeRole,
        actor.user,
        row as CorrespondenceScopeDoc,
        CORRESPONDENCE_CONFIDENTIALITY_LOADERS,
      )
    ) {
      visible.push(row);
    }
  }

  return visible;
};

const visibleCorrespondenceRows = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceFilter,
  window?: { skip: number; limit: number },
): Promise<Record<string, unknown>[]> => {
  const { match, confidentialityAtDb } = await buildVisibleCorrespondenceMatch(
    actor,
    filter,
  );
  const { correspondence } = await loadModels();
  const pipeline: Record<string, unknown>[] = [
    { $match: match },
    { $sort: resolveCorrespondenceSort(filter) },
  ];

  if (confidentialityAtDb) {
    if (window) {
      pipeline.push({ $skip: window.skip }, { $limit: window.limit });
    }

    return await correspondence.aggregation({ pipeline }).toArray();
  }

  const rows = await correspondence.aggregation({ pipeline }).toArray();
  const visible = await applyInMemoryConfidentiality(actor, rows);

  if (!window) return visible;

  return visible.slice(window.skip, window.skip + window.limit);
};

export const listCorrespondences = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceFilter = {},
): Promise<Record<string, unknown>[]> => {
  const { limit, skip } = clampListPagination(filter);
  const page = await visibleCorrespondenceRows(actor, filter, { skip, limit });

  if (!filter.get || page.length === 0) return page;

  const ids = page
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const { correspondence } = await loadModels();

  return await correspondence.aggregation({
    pipeline: [
      { $match: { _id: { $in: ids } } },
      { $sort: resolveCorrespondenceSort(filter) },
    ],
    projection: filter.get,
  }).toArray();
};

export const countCorrespondences = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceFilter = {},
): Promise<number> => {
  const { match, confidentialityAtDb } = await buildVisibleCorrespondenceMatch(
    actor,
    filter,
  );
  const { correspondence } = await loadModels();

  if (!confidentialityAtDb) {
    const rows = await correspondence.aggregation({
      pipeline: [
        { $match: match },
        { $sort: resolveCorrespondenceSort(filter) },
      ],
    }).toArray();

    return (await applyInMemoryConfidentiality(actor, rows)).length;
  }

  const counted = await correspondence.aggregation({
    pipeline: [{ $match: match }, { $count: "total" }],
  }).toArray();

  return Number(counted[0]?.total ?? 0);
};

const assertEditableStatus = (status: unknown): void => {
  if (status !== "Draft" && status !== "Registered") {
    throwError("Correspondence is not editable in its current state");
  }
};

export const updateCorrespondence = async (
  actor: CorrespondenceActor,
  input: UpdateCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const { _id, get, ...fields } = input;
  const doc = await loadCorrespondenceForActor(actor, _id);

  assertCanEditCorrespondence(actor.activeRole, actor.user, doc);
  assertEditableStatus(doc.status);

  const now = new Date();
  const updateFields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && MUTABLE_CORRESPONDENCE_FIELDS.has(key)) {
      updateFields[key] = key === "dueDate" ? toDate(value) : value;
    }
  }

  const objectId = toObjectId(_id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  return await correspondence.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: { ...updateFields, updatedAt: now, lastActionAt: now },
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, "updated"),
      },
    },
    projection: get,
  });
};

export const updateCorrespondenceRelations = async (
  actor: CorrespondenceActor,
  input: UpdateCorrespondenceRelationsInput,
): Promise<Record<string, unknown> | null> => {
  const {
    _id,
    get,
    attachmentIds,
    tagIds,
    categoryId,
    templateId,
    replyToId,
  } = input;
  const doc = await loadCorrespondenceForActor(actor, _id);

  assertCanEditCorrespondence(actor.activeRole, actor.user, doc);
  assertEditableStatus(doc.status);

  const objectId = toObjectId(_id);
  if (!objectId) throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );

  const models = await loadModels();
  const { correspondence } = models;

  if (attachmentIds !== undefined) {
    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        attachments: {
          _ids: attachmentIds
            .map((id) => toObjectId(id))
            .filter((id): id is ObjectId => id !== null),
          relatedRelations: {},
        },
      },
      replace: true,
    });
  }

  if (tagIds !== undefined) {
    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        tags: {
          _ids: tagIds
            .map((id) => toObjectId(id))
            .filter((id): id is ObjectId => id !== null),
          relatedRelations: {},
        },
      },
      replace: true,
    });
  }

  const singleRelations: [
    string | null | undefined,
    string,
    string,
    "category" | "template" | "replyTo",
  ][] = [
    [categoryId, "category", "correspondences", "category"],
    [templateId, "template", "correspondences", "template"],
    [replyToId, "replyTo", "replies", "replyTo"],
  ];

  for (const [id, relation, reverse, kind] of singleRelations) {
    if (id === undefined) continue;

    if (id === null || id === "") {
      await correspondence.findOneAndUpdate({
        filter: { _id: objectId },
        update: { $unset: { [relation]: "" } },
      });
      continue;
    }

    const relationObjectId = toObjectId(id);
    if (!relationObjectId) throwError(FORBIDDEN);

    if (organizationId === null) return throwError(FORBIDDEN);

    const targetModel = kind === "category"
      ? models.correspondenceCategory
      : kind === "template"
      ? models.correspondenceTemplate
      : models.correspondence;

    await assertRelationTargetBelongsToOrganization(
      targetModel,
      id,
      organizationId,
    );

    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        [relation]: {
          _ids: relationObjectId,
          relatedRelations: { [reverse]: true },
        },
      },
      replace: true,
    });
  }

  const now = new Date();
  return await correspondence.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: { updatedAt: now, lastActionAt: now },
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, "updated"),
      },
    },
    projection: get,
  });
};

export const removeCorrespondence = async (
  actor: CorrespondenceActor,
  input: RemoveCorrespondenceInput,
): Promise<unknown> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanEditCorrespondence(actor.activeRole, actor.user, doc);

  if (doc.status !== "Draft") {
    throwError("Only Draft correspondence can be removed");
  }

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  return await correspondence.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

const FORBIDDEN = "You cant do this";

const normalizeId = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;

  return String(value);
};

const userUnitIds = (user: CorrespondenceUser | undefined): string[] =>
  (user?.units ?? [])
    .map((unit) => normalizeId(unit?._id))
    .filter((id): id is string => id !== null);

const userOrganizationIds = (
  user: CorrespondenceUser | undefined,
): string[] =>
  dedupe([
    ...(user?.organizations ?? [])
      .map((organization) => normalizeId(organization?._id))
      .filter((id): id is string => id !== null),
    ...(user?.units ?? [])
      .map((unit) => normalizeId(unit?.organization?._id))
      .filter((id): id is string => id !== null),
  ]);

const embeddedUnitMatchesScope = (
  unit: CorrespondenceScopeDoc["ownerUnit"],
  scopeId: string,
): boolean => {
  const seen = new Set<string>();
  let current = unit ?? null;

  while (current) {
    const currentId = normalizeId(current._id);

    if (currentId !== null) {
      if (currentId === scopeId) return true;
      if (seen.has(currentId)) return false;
      seen.add(currentId);
    }

    current = current.parentUnit ?? null;
  }

  return false;
};

const isUnitMember = (
  user: CorrespondenceUser | undefined,
  unitId: unknown,
): boolean => {
  const normalizedUnitId = normalizeId(unitId);
  if (normalizedUnitId === null) return false;

  return userUnitIds(user).includes(normalizedUnitId);
};

const unitIsWithinUserUnits = (
  user: CorrespondenceUser | undefined,
  unit: CorrespondenceScopeDoc["ownerUnit"],
): boolean => {
  const memberUnitIds = new Set(userUnitIds(user));
  if (memberUnitIds.size === 0) return false;

  const seen = new Set<string>();
  let current = unit ?? null;

  while (current) {
    const currentId = normalizeId(current._id);

    if (currentId !== null) {
      if (memberUnitIds.has(currentId)) return true;
      if (seen.has(currentId)) return false;
      seen.add(currentId);
    }

    current = current.parentUnit ?? null;
  }

  return false;
};

const isDocumentInUserScope = (
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const organizationId = normalizeId(doc.organization?._id);

  if (
    organizationId !== null &&
    userOrganizationIds(user).includes(organizationId)
  ) {
    return true;
  }

  return unitIsWithinUserUnits(user, doc.ownerUnit) ||
    unitIsWithinUserUnits(user, doc.senderUnit);
};

const matchesOrganization = (
  activeRole: ActiveRole,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const scopeId = normalizeId(activeRole.scopeId);

  return activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    scopeId !== null &&
    scopeId === normalizeId(doc.organization?._id);
};

const matchesUnitScope = (
  activeRole: ActiveRole,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const scopeId = normalizeId(activeRole.scopeId);
  if (scopeId === null) return false;

  return embeddedUnitMatchesScope(doc.ownerUnit, scopeId) ||
    embeddedUnitMatchesScope(doc.senderUnit, scopeId);
};

const isAuthor = (
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc,
): boolean => {
  const userId = normalizeId(user?._id);

  return userId !== null && userId === normalizeId(doc.createdBy?._id);
};

const userHasManageFeature = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
): boolean => {
  if (!user) return false;

  return hasFeature(
    user as unknown as Parameters<typeof hasFeature>[0],
    "canManageCorrespondence",
    activeRole,
  );
};

/**
 * Asserts the confidentiality layer for a correspondence document.
 *
 * IMPORTANT: This is NOT a standalone read guard. `Public`/`Internal` documents
 * pass here without a scope check by design. Callers MUST also enforce read
 * scope via `correspondenceReadMatch` (or an equivalent) before treating the
 * document as readable.
 */
export const assertCorrespondenceConfidentiality = async (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
  options: CorrespondenceConfidentialityOptions = {},
): Promise<void> => {
  const allowed = await correspondenceConfidentialityMatch(
    activeRole,
    user,
    doc,
    options,
  );

  if (!allowed) throwError(FORBIDDEN);
};

export const assertCanWriteCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (isAuthor(user, target)) return;
      if (
        isUnitMember(user, target.ownerUnit?._id) ||
        isUnitMember(user, target.senderUnit?._id)
      ) {
        return;
      }
      break;
    case "Ordinary":
      if (isAuthor(user, target)) return;
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

export const assertCanEditCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (isAuthor(user, target)) return;
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

export const assertCanManageCorrespondence = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  doc: CorrespondenceScopeDoc | null | undefined,
): void => {
  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);
  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (matchesOrganization(activeRole, target)) return;
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" && matchesUnitScope(activeRole, target)
      ) {
        return;
      }
      break;
    case "Employee":
      if (
        userHasManageFeature(activeRole, user) &&
        isDocumentInUserScope(user, target)
      ) {
        return;
      }
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

type CorrespondenceFeature = Parameters<typeof hasFeature>[1];

export type RegisterCorrespondenceInput = {
  _id: string;
  number?: string;
  date?: Date | string;
  get?: Record<string, unknown>;
};

export type SendCorrespondenceInput = {
  _id: string;
  note?: string;
  get?: Record<string, unknown>;
};

export type ReplyCorrespondenceInput = {
  _id: string;
  subject?: string;
  content?: string;
  attachmentIds?: string[];
  get?: Record<string, unknown>;
};

export type ReceiveCorrespondenceInput = {
  _id: string;
  note?: string;
  get?: Record<string, unknown>;
};

export type CompleteCorrespondenceInput = {
  _id: string;
  comment?: string;
  get?: Record<string, unknown>;
};

export type ArchiveCorrespondenceInput = {
  _id: string;
  get?: Record<string, unknown>;
};

export type CancelCorrespondenceInput = {
  _id: string;
  reason: string;
  get?: Record<string, unknown>;
};

export type MarkCorrespondenceReadInput = {
  _id: string;
  get?: Record<string, unknown>;
};

export type BulkCorrespondenceActionName =
  | "archive"
  | "cancel"
  | "assign"
  | "read";

export type BulkCorrespondencePayload = {
  ownerUnitId?: string;
  assignedToId?: string;
  reason?: string;
  note?: string;
  comment?: string;
};

export type BulkCorrespondenceActionInput = {
  _ids: string[];
  action: BulkCorrespondenceActionName;
  payload?: BulkCorrespondencePayload;
};

export type BulkCorrespondenceActionResult = {
  succeeded: string[];
  failed: { _id: string; error: string }[];
};

const hasFeatureForActor = (
  activeRole: ActiveRole,
  user: CorrespondenceUser | undefined,
  feature: CorrespondenceFeature,
): boolean => {
  if (!user) return false;

  return hasFeature(
    user as unknown as Parameters<typeof hasFeature>[0],
    feature,
    activeRole,
  );
};

export const assertFeatureScoped = (
  actor: CorrespondenceActor,
  doc: Record<string, unknown> | null | undefined,
  feature: CorrespondenceFeature,
): void => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return;
  if (!doc) throwError(FORBIDDEN);

  const target = doc as CorrespondenceScopeDoc;

  switch (activeRole.name) {
    case "OrgHead":
      if (
        matchesOrganization(activeRole, target) &&
        hasFeatureForActor(activeRole, user, feature)
      ) {
        return;
      }
      break;
    case "UnitHead":
      if (
        activeRole.scopeType === "unit" &&
        matchesUnitScope(activeRole, target) &&
        hasFeatureForActor(activeRole, user, feature)
      ) {
        return;
      }
      break;
    case "Employee":
      if (
        isCorrespondenceParticipant(
          target,
          normalizeId(user?._id),
          userUnitIds(user),
        ) &&
        hasFeatureForActor(activeRole, user, feature)
      ) {
        return;
      }
      break;
    default:
      break;
  }

  throwError(FORBIDDEN);
};

const safeNotifyStatusChanged = async (
  correspondenceId: string,
  previousStatus: string,
  nextStatus: string,
): Promise<void> => {
  try {
    await notifyStatusChanged(correspondenceId, previousStatus, nextStatus);
  } catch {
    // Notifications must never fail a lifecycle transition.
  }
};

const runCorrespondenceRulesGuarded = async (
  actor: CorrespondenceActor,
  correspondenceId: string,
  trigger: RuleTrigger,
  event?: string,
): Promise<void> => {
  try {
    const objectId = toObjectId(correspondenceId);
    if (!objectId) return;

    const { correspondence } = await loadModels();
    const doc = await correspondence.findOne({
      filters: { _id: objectId },
    });
    if (!doc) return;

    const organizationId = normalizeId(
      (doc.organization as { _id?: unknown } | null)?._id,
    );
    if (!organizationId) return;

    const senderUnitId = normalizeId(
      (doc.senderUnit as { _id?: unknown } | null)?._id,
    );
    const ownerUnitId = normalizeId(
      (doc.ownerUnit as { _id?: unknown } | null)?._id,
    );

    await evaluateCorrespondenceRules({
      organizationId,
      trigger,
      context: {
        event,
        correspondence: doc,
        organizationId,
        actorUserId: normalizeId(actor.user._id) ?? undefined,
        actorUnitId: senderUnitId ?? ownerUnitId ?? undefined,
      },
      actor,
    });
  } catch {
    // Rules must never fail a lifecycle transition.
  }
};

const commitLifecycleUpdate = async (
  actor: CorrespondenceActor,
  id: string,
  fields: Record<string, unknown>,
  action: string,
  details?: Record<string, unknown>,
  get?: Record<string, unknown>,
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(id);
  if (!objectId) return throwError(FORBIDDEN);

  const now = new Date();
  const { correspondence } = await loadModels();

  return await correspondence.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: { ...fields, lastActionAt: now, updatedAt: now },
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, action, {
          details,
        }),
      },
    },
    ...(get ? { projection: get } : {}),
  });
};

const correspondenceOrganizationId = (
  doc: Record<string, unknown>,
): string => {
  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );

  if (!organizationId) return throwError(FORBIDDEN);

  return organizationId;
};

const correspondenceDirection = (
  doc: Record<string, unknown>,
): CorrespondenceDirection => doc.direction as CorrespondenceDirection;

export const registerCorrespondence = async (
  actor: CorrespondenceActor,
  input: RegisterCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canManageCorrespondence");

  const previousStatus = String(doc.status);
  const direction = correspondenceDirection(doc);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Registered",
    direction,
  );

  const organizationId = correspondenceOrganizationId(doc);
  const registeredAt = toDate(input.date) ?? new Date();
  let number: string;

  if (input.number !== undefined) {
    const manualNumber = input.number.trim();
    if (!manualNumber) {
      return throwError("Correspondence number must not be empty");
    }

    await assertManualNumberAvailable(organizationId, manualNumber);
    number = manualNumber;
  } else {
    const { nextCorrespondenceNumber } = await import(
      "../../utils/correspondenceNumbering.ts"
    );
    const allocated = await nextCorrespondenceNumber({
      organizationId,
      direction,
      date: registeredAt,
    });
    number = allocated.number;
  }

  let updated: Record<string, unknown> | null;
  try {
    updated = await commitLifecycleUpdate(
      actor,
      input._id,
      { status: "Registered", number, registeredAt },
      "registered",
      { number },
      input.get,
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return throwError(
        "Correspondence number already exists for this organization",
      );
    }
    throw error;
  }

  await safeNotifyStatusChanged(input._id, previousStatus, "Registered");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_register",
    "registered",
  );
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

export const sendCorrespondence = async (
  actor: CorrespondenceActor,
  input: SendCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canDispatchCorrespondence");

  if (correspondenceDirection(doc) !== "outgoing") {
    return throwError("Only outgoing correspondence can be sent");
  }

  const previousStatus = String(doc.status);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Sent",
    "outgoing",
  );

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    { status: "Sent", sentAt: new Date() },
    "sent",
    input.note !== undefined ? { note: input.note } : undefined,
    input.get,
  );

  const replyToId = relationIdOf(doc, "replyTo");
  if (updated && replyToId) {
    try {
      const originalObjectId = toObjectId(replyToId);
      if (originalObjectId) {
        const { correspondence } = await loadModels();
        const original = await correspondence.findOne({
          filters: { _id: originalObjectId },
        });
        const originalStatus = String(original?.status ?? "");

        if (
          original &&
          originalStatus !== "Replied" &&
          originalStatus !== "Archived" &&
          originalStatus !== "Cancelled"
        ) {
          try {
            assertCanWriteCorrespondence(
              actor.activeRole,
              actor.user,
              original,
            );
            assertCorrespondenceTransition(
              originalStatus as CorrespondenceStatus,
              "Replied",
              original.direction as CorrespondenceDirection,
            );
            const now = new Date();
            await correspondence.findOneAndUpdate({
              filter: { _id: originalObjectId, status: originalStatus },
              update: {
                $set: {
                  status: "Replied",
                  lastActionAt: now,
                  updatedAt: now,
                },
                $push: {
                  history: buildCorrespondenceHistoryEntry(actor, "replied"),
                },
              },
            });
          } catch {
            // Original cannot move to Replied; sending the reply still succeeds.
          }
        }
      }
    } catch {
      // Reply linkage must never fail sending.
    }
  }

  await safeNotifyStatusChanged(input._id, previousStatus, "Sent");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

export const receiveCorrespondence = async (
  actor: CorrespondenceActor,
  input: ReceiveCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canManageCorrespondence");

  if (correspondenceDirection(doc) !== "incoming") {
    return throwError("Only incoming correspondence can be received");
  }

  const previousStatus = String(doc.status);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Received",
    "incoming",
  );

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    { status: "Received", receivedAt: new Date() },
    "received",
    input.note !== undefined ? { note: input.note } : undefined,
    input.get,
  );

  await safeNotifyStatusChanged(input._id, previousStatus, "Received");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_receive",
    "received",
  );
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

export const completeCorrespondence = async (
  actor: CorrespondenceActor,
  input: CompleteCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canArchiveCorrespondence");

  const previousStatus = String(doc.status);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Completed",
    correspondenceDirection(doc),
  );

  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  const blocking = await correspondenceRouting.findOne({
    filters: {
      "correspondence._id": objectId,
      isBlocking: true,
      status: { $in: ["pending", "in_progress", "overdue"] },
    },
    projection: { _id: 1 },
  });

  if (blocking) {
    return throwError(
      "Cannot complete correspondence while blocking routings are still open",
    );
  }

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    { status: "Completed", completedAt: new Date() },
    "completed",
    input.comment !== undefined ? { comment: input.comment } : undefined,
    input.get,
  );

  await safeNotifyStatusChanged(input._id, previousStatus, "Completed");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

export const archiveCorrespondence = async (
  actor: CorrespondenceActor,
  input: ArchiveCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canArchiveCorrespondence");

  const previousStatus = String(doc.status);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Archived",
    correspondenceDirection(doc),
  );

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    { status: "Archived", archivedAt: new Date() },
    "archived",
    undefined,
    input.get,
  );

  await safeNotifyStatusChanged(input._id, previousStatus, "Archived");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

export const cancelCorrespondence = async (
  actor: CorrespondenceActor,
  input: CancelCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const reason = input.reason?.trim();
  if (!reason) {
    return throwError("Cancellation reason is required");
  }

  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertFeatureScoped(actor, doc, "canArchiveCorrespondence");

  const previousStatus = String(doc.status);
  assertCorrespondenceTransition(
    previousStatus as CorrespondenceStatus,
    "Cancelled",
    correspondenceDirection(doc),
  );

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    { status: "Cancelled" },
    "cancelled",
    { reason },
    input.get,
  );

  await safeNotifyStatusChanged(input._id, previousStatus, "Cancelled");
  await runCorrespondenceRulesGuarded(
    actor,
    input._id,
    "on_status_change",
    "status_changed",
  );

  return updated;
};

const applyCorrespondenceReadState = async (
  actor: CorrespondenceActor,
  doc: Record<string, unknown>,
  get?: Record<string, unknown>,
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(normalizeId(doc._id));
  if (!objectId) return throwError(FORBIDDEN);

  const userId = normalizeId(actor.user._id);
  const userObjectId = toObjectId(userId);
  if (!userId || !userObjectId) return throwError(FORBIDDEN);

  const documentOrganizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  const scopedUnitId = actor.activeRole.scopeType === "unit"
    ? normalizeId(actor.activeRole.scopeId)
    : null;
  const fallbackUnitId = (actor.user.units ?? [])
    .filter((memberUnit) =>
      documentOrganizationId !== null &&
      normalizeId(memberUnit?.organization?._id) === documentOrganizationId
    )
    .map((memberUnit) => normalizeId(memberUnit?._id))
    .find((unitId): unitId is string => unitId !== null) ?? null;
  const activeUnitId = scopedUnitId ?? fallbackUnitId ??
    userUnitIds(actor.user)[0] ?? null;
  const activeUnitObjectId = activeUnitId ? toObjectId(activeUnitId) : null;

  const { correspondence } = await loadModels();

  const readByUsers = (doc.readByUsers as { _id?: unknown }[] | undefined) ??
    [];
  if (!readByUsers.some((entry) => normalizeId(entry?._id) === userId)) {
    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        readByUsers: {
          _ids: [userObjectId],
          relatedRelations: { readCorrespondences: true },
        },
      },
    });
  }

  if (activeUnitId && activeUnitObjectId) {
    const readByUnits = (doc.readByUnits as { _id?: unknown }[] | undefined) ??
      [];
    if (
      !readByUnits.some((entry) => normalizeId(entry?._id) === activeUnitId)
    ) {
      await correspondence.addRelation({
        filters: { _id: objectId },
        relations: {
          readByUnits: {
            _ids: [activeUnitObjectId],
            relatedRelations: { readCorrespondences: true },
          },
        },
      });
    }
  }

  const recipients =
    (doc.recipients as Record<string, unknown>[] | undefined) ??
      [];
  const readAt = new Date();
  let changed = false;

  const nextRecipients = recipients.map((recipient) => {
    const matchesUser = normalizeId(recipient.userId) === userId;
    const matchesUnit = activeUnitId !== null &&
      normalizeId(recipient.unitId) === activeUnitId;

    if ((matchesUser || matchesUnit) && !recipient.readAt) {
      changed = true;
      return { ...recipient, readAt };
    }

    return recipient;
  });

  if (changed) {
    await correspondence.findOneAndUpdate({
      filter: { _id: objectId },
      update: {
        $set: {
          recipients: nextRecipients,
          lastActionAt: readAt,
          updatedAt: readAt,
        },
      },
    });
  }

  return await correspondence.findOne({
    filters: { _id: objectId },
    ...(get ? { projection: get } : {}),
  });
};

export const markCorrespondenceRead = async (
  actor: CorrespondenceActor,
  input: MarkCorrespondenceReadInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);
  return await applyCorrespondenceReadState(actor, doc, input.get);
};

export type AssignCorrespondenceInput = {
  _id: string;
  ownerUnitId?: string;
  assignedToId?: string;
  comment?: string;
  get?: Record<string, unknown>;
};

export const assignCorrespondence = async (
  actor: CorrespondenceActor,
  input: AssignCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);

  if (doc.status === "Archived" || doc.status === "Cancelled") {
    throwError("Correspondence is read-only in its current state");
  }

  const organizationId = correspondenceOrganizationId(doc);
  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  let ownerUnitObjectId: ObjectId | null = null;
  let assignedToObjectId: ObjectId | null = null;

  if (input.ownerUnitId !== undefined) {
    const ownerUnitId = normalizeId(input.ownerUnitId);
    ownerUnitObjectId = toObjectId(ownerUnitId);
    if (!ownerUnitId || !ownerUnitObjectId) return throwError(FORBIDDEN);

    await assertUnitsBelongToOrganization(organizationId, [ownerUnitId]);
  }

  if (input.assignedToId !== undefined) {
    const assignedToId = normalizeId(input.assignedToId);
    assignedToObjectId = toObjectId(assignedToId);
    if (!assignedToId || !assignedToObjectId) {
      return throwError(FORBIDDEN);
    }

    await assertUserBelongsToOrganization(assignedToId, organizationId);
  }

  if (!ownerUnitObjectId && !assignedToObjectId) {
    throwError("No assignment target provided");
  }

  const { correspondence } = await loadModels();

  if (ownerUnitObjectId) {
    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        ownerUnit: {
          _ids: ownerUnitObjectId,
          relatedRelations: { ownedCorrespondences: true },
        },
      },
      replace: true,
    });
  }

  if (assignedToObjectId) {
    await correspondence.addRelation({
      filters: { _id: objectId },
      relations: {
        assignedTo: {
          _ids: assignedToObjectId,
          relatedRelations: { assignedCorrespondences: true },
        },
      },
      replace: true,
    });
  }

  await commitLifecycleUpdate(
    actor,
    input._id,
    {},
    "assigned",
    stripUndefined({
      ownerUnitId: input.ownerUnitId,
      assignedToId: input.assignedToId,
      comment: input.comment,
    }),
    input.get,
  );

  return await correspondence.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const bulkCorrespondenceAction = async (
  actor: CorrespondenceActor,
  input: BulkCorrespondenceActionInput,
): Promise<BulkCorrespondenceActionResult> => {
  const succeeded: string[] = [];
  const failed: { _id: string; error: string }[] = [];

  for (const rawId of input._ids ?? []) {
    const id = String(rawId);

    try {
      switch (input.action) {
        case "archive":
          await archiveCorrespondence(actor, { _id: id });
          break;
        case "cancel":
          await cancelCorrespondence(actor, {
            _id: id,
            reason: input.payload?.reason ?? "",
          });
          break;
        case "assign":
          await assignCorrespondence(actor, {
            _id: id,
            ...(input.payload ?? {}),
          });
          break;
        case "read":
          await markCorrespondenceRead(actor, { _id: id });
          break;
        default:
          throwError("Unsupported bulk action");
      }

      succeeded.push(id);
    } catch (error) {
      failed.push({
        _id: id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { succeeded, failed };
};

export type RoutingTargetInput = {
  toUnitId: string;
  toUserId?: string;
  action?: string;
  instruction?: string;
  dueDate?: Date | string;
  isUrgent?: boolean;
  isBlocking?: boolean;
  isCc?: boolean;
  parentRoutingId?: string;
};

export type ReferCorrespondenceInput = {
  _id: string;
  routings: RoutingTargetInput[];
  comment?: string;
  get?: Record<string, unknown>;
};

export type RoutingFilter = {
  correspondenceId?: string;
  toUserId?: string;
  toUnitId?: string;
  fromUserId?: string;
  status?: string | string[];
  action?: string;
  isBlocking?: boolean;
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

export type MyTasksFilter = {
  status?: string | string[];
  action?: string;
  dueBefore?: Date | string;
  page?: number;
  limit?: number;
};

export type DecideRoutingInput = {
  _id: string;
  decision: "approve" | "reject";
  comment?: string;
  get?: Record<string, unknown>;
};

export type CompleteRoutingInput = {
  _id: string;
  comment?: string;
  get?: Record<string, unknown>;
};

export type MarkRoutingReadInput = {
  _id: string;
  get?: Record<string, unknown>;
};

export type UpdateRoutingInput = {
  _id: string;
  fields: Record<string, unknown>;
  get?: Record<string, unknown>;
};

const OPEN_ROUTING_STATUSES = ["pending", "in_progress", "overdue"] as const;

const ROUTING_MUTABLE_FIELDS = new Set([
  "action",
  "status",
  "sequence",
  "instruction",
  "dueDate",
  "isUrgent",
  "isBlocking",
  "comment",
  "metadata",
]);

const routingEmbeddedId = (
  value: unknown,
): string | null => normalizeId((value as { _id?: unknown } | null)?._id);

const isOpenRoutingStatus = (status: unknown): boolean =>
  OPEN_ROUTING_STATUSES.includes(
    String(status) as typeof OPEN_ROUTING_STATUSES[number],
  );

const loadRoutingCorrespondence = async (
  routing: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const correspondenceId = routingEmbeddedId(routing.correspondence);
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  const doc = await correspondence.findOne({ filters: { _id: objectId } });

  if (!doc) return throwError(FORBIDDEN);

  return doc;
};

const routingParticipantMatches = (
  actor: CorrespondenceActor,
  routing: Record<string, unknown>,
  options: { decideOnly?: boolean } = {},
): boolean => {
  const { user } = actor;
  const userId = normalizeId(user._id);
  const unitIds = userUnitIds(user);

  const toUserId = routingEmbeddedId(routing.toUser);
  const fromUserId = routingEmbeddedId(routing.fromUser);
  const toUnitId = routingEmbeddedId(routing.toUnit);
  const fromUnitId = routingEmbeddedId(routing.fromUnit);

  const isTargetUser = userId !== null && userId === toUserId;
  const isTargetUnit = toUnitId !== null && unitIds.includes(toUnitId);

  if (isTargetUser || isTargetUnit) return true;
  if (options.decideOnly) return false;

  const isFromUser = userId !== null && userId === fromUserId;
  const isFromUnit = fromUnitId !== null && unitIds.includes(fromUnitId);

  return isFromUser || isFromUnit;
};

const routingUnitMatchesScope = (
  routing: Record<string, unknown>,
  scopeId: string,
): boolean =>
  embeddedUnitMatchesScope(
    routing.toUnit as CorrespondenceScopeDoc["ownerUnit"],
    scopeId,
  ) ||
  embeddedUnitMatchesScope(
    routing.fromUnit as CorrespondenceScopeDoc["ownerUnit"],
    scopeId,
  );

const assertRoutingCorrespondenceScope = async (
  actor: CorrespondenceActor,
  routing: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const { activeRole, user } = actor;
  const doc = await loadRoutingCorrespondence(routing);

  if (isScopeBypass(activeRole, user)) return doc;

  if (activeRole.name === "OrgHead") {
    if (!matchesOrganization(activeRole, doc as CorrespondenceScopeDoc)) {
      throwError(FORBIDDEN);
    }
  } else if (activeRole.name === "UnitHead") {
    if (activeRole.scopeType !== "unit") throwError(FORBIDDEN);

    const scopeId = normalizeId(activeRole.scopeId) ??
      throwError(FORBIDDEN);

    const roleUnit = await loadUnit(scopeId);
    const roleOrganizationId = normalizeId(
      (roleUnit?.organization as { _id?: unknown } | null)?._id,
    );
    const documentOrganizationId = normalizeId(
      (doc.organization as { _id?: unknown } | null)?._id,
    );

    const routingTargetMatch = roleOrganizationId !== null &&
      roleOrganizationId === documentOrganizationId &&
      routingUnitMatchesScope(routing, scopeId);

    if (
      !routingTargetMatch &&
      !matchesUnitScope(activeRole, doc as CorrespondenceScopeDoc)
    ) {
      throwError(FORBIDDEN);
    }
  }

  await assertCorrespondenceConfidentiality(
    activeRole,
    user,
    doc as CorrespondenceScopeDoc,
  );

  return doc;
};

const assertCanAccessRouting = async (
  actor: CorrespondenceActor,
  routing: Record<string, unknown>,
  options: { decideOnly?: boolean } = {},
): Promise<Record<string, unknown>> => {
  const { activeRole, user } = actor;

  if (
    !isScopeBypass(activeRole, user) &&
    !routingParticipantMatches(actor, routing, {
      decideOnly: options.decideOnly,
    })
  ) {
    throwError(FORBIDDEN);
  }

  return await assertRoutingCorrespondenceScope(actor, routing);
};

const loadRoutingForActor = async (
  _actor: CorrespondenceActor,
  id: string,
): Promise<Record<string, unknown>> => {
  const objectId = toObjectId(id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  const routing = await correspondenceRouting.findOne({
    filters: { _id: objectId },
  });

  if (!routing) return throwError(FORBIDDEN);

  return routing;
};

const resolveRoutingFromUnitId = async (
  actor: CorrespondenceActor,
  doc: Record<string, unknown>,
  organizationId: string,
): Promise<string> => {
  const { activeRole, user } = actor;
  const scopedUnitId = activeRole.scopeType === "unit"
    ? normalizeId(activeRole.scopeId)
    : null;

  const candidates = dedupe([
    ...(scopedUnitId ? [scopedUnitId] : []),
    ...userUnitIds(user),
    normalizeId((doc.ownerUnit as { _id?: unknown } | null)?._id),
    normalizeId((doc.senderUnit as { _id?: unknown } | null)?._id),
  ].filter((candidate): candidate is string => candidate !== null));

  for (const candidate of candidates) {
    const unitDoc = await loadUnit(candidate);
    if (
      unitDoc &&
      normalizeId((unitDoc.organization as { _id?: unknown } | null)?._id) ===
        organizationId
    ) {
      return candidate;
    }
  }

  return throwError(FORBIDDEN);
};

const maxRoutingSequence = async (
  correspondenceId: string,
): Promise<number> => {
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return 0;

  const { correspondenceRouting } = await loadModels();
  const rows = await correspondenceRouting.aggregation({
    pipeline: [
      { $match: { "correspondence._id": objectId } },
      { $sort: { sequence: -1 } },
      { $limit: 1 },
    ],
  }).toArray();

  return rows.length === 0 ? 0 : Number(rows[0].sequence) || 0;
};

const validateRoutingTargets = async (
  correspondenceId: string,
  organizationId: string,
  targets: RoutingTargetInput[],
): Promise<void> => {
  for (const target of targets) {
    const toUnitId = normalizeId(target.toUnitId);
    if (toUnitId === null || !toObjectId(toUnitId)) throwError(FORBIDDEN);

    if (target.toUserId !== undefined) {
      const toUserId = normalizeId(target.toUserId);
      if (toUserId === null || !toObjectId(toUserId)) throwError(FORBIDDEN);
    }

    if (target.parentRoutingId !== undefined) {
      const parentRoutingId = normalizeId(target.parentRoutingId);
      if (parentRoutingId === null || !toObjectId(parentRoutingId)) {
        throwError(FORBIDDEN);
      }
    }
  }

  const unitIds = dedupe(
    targets
      .map((target) => normalizeId(target.toUnitId))
      .filter((id): id is string => id !== null),
  );

  await assertUnitsBelongToOrganization(organizationId, unitIds);

  for (const target of targets) {
    const toUserId = normalizeId(target.toUserId);
    if (toUserId === null) continue;

    await assertUserBelongsToOrganization(toUserId, organizationId);
  }

  const correspondenceObjectId = toObjectId(correspondenceId);
  if (!correspondenceObjectId) throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();

  for (const target of targets) {
    const parentRoutingId = normalizeId(target.parentRoutingId);
    if (parentRoutingId === null) continue;

    const parentObjectId = toObjectId(parentRoutingId);
    if (!parentObjectId) throwError(FORBIDDEN);

    const parent = await correspondenceRouting.findOne({
      filters: {
        _id: parentObjectId,
        "correspondence._id": correspondenceObjectId,
      },
      projection: { _id: 1 },
    });

    if (!parent) throwError(FORBIDDEN);
  }
};

const createRoutingRow = async (
  actor: CorrespondenceActor,
  correspondenceId: string,
  fromUnitId: string,
  target: RoutingTargetInput,
  sequence: number,
): Promise<Record<string, unknown> | null> => {
  const { user } = actor;
  const correspondenceObjectId = toObjectId(correspondenceId);
  const fromUnitObjectId = toObjectId(fromUnitId);
  const fromUserObjectId = toObjectId(user._id);
  const toUnitObjectId = toObjectId(target.toUnitId);
  const toUserObjectId = toObjectId(target.toUserId);
  const parentRoutingObjectId = toObjectId(target.parentRoutingId);

  if (
    !correspondenceObjectId ||
    !fromUnitObjectId ||
    !fromUserObjectId ||
    !toUnitObjectId
  ) {
    return throwError(FORBIDDEN);
  }

  const isCc = target.isCc === true;
  const now = new Date();

  const doc = stripUndefined({
    action: isCc ? "cc" : target.action ?? "refer",
    status: isCc ? "done" : "pending",
    sequence,
    instruction: target.instruction,
    dueDate: toDate(target.dueDate),
    isUrgent: target.isUrgent ?? false,
    isBlocking: isCc ? false : target.isBlocking ?? true,
    ...(isCc ? { completedAt: now } : {}),
  });

  const relations: Record<string, unknown> = {
    correspondence: {
      _ids: correspondenceObjectId,
      relatedRelations: { routings: true },
    },
    fromUnit: {
      _ids: fromUnitObjectId,
      relatedRelations: { outgoingRoutings: true },
    },
    fromUser: {
      _ids: fromUserObjectId,
      relatedRelations: { sentRoutings: true },
    },
    toUnit: {
      _ids: toUnitObjectId,
      relatedRelations: { incomingRoutings: true },
    },
  };

  if (toUserObjectId) {
    relations.toUser = {
      _ids: toUserObjectId,
      relatedRelations: { assignedRoutings: true },
    };
  }

  if (parentRoutingObjectId) {
    relations.parentRouting = {
      _ids: parentRoutingObjectId,
      relatedRelations: { childRoutings: true },
    };
  }

  const { correspondenceRouting } = await loadModels();
  const created = await correspondenceRouting.insertOne({ doc, relations });

  if (created?._id) {
    try {
      await notifyRoutingCreated(String(created._id));
    } catch {
      // Notifications must never fail routing creation.
    }
  }

  return created;
};

const createRoutingRowsForActor = async (
  actor: CorrespondenceActor,
  input: ReferCorrespondenceInput,
): Promise<{
  correspondence: Record<string, unknown> | null;
  created: (Record<string, unknown> | null)[];
}> => {
  const targets = input.routings ?? [];
  if (targets.length === 0) {
    throwError("At least one routing target is required");
  }

  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);

  const currentStatus = String(doc.status);
  if (currentStatus === "Draft") {
    throwError("Correspondence must be registered before routing");
  }
  if (currentStatus === "Archived" || currentStatus === "Cancelled") {
    throwError("Correspondence is read-only in its current state");
  }

  const organizationId = correspondenceOrganizationId(doc);
  await validateRoutingTargets(input._id, organizationId, targets);

  const fromUnitId = await resolveRoutingFromUnitId(
    actor,
    doc,
    organizationId,
  );
  const startSequence = await maxRoutingSequence(input._id);
  const created: (Record<string, unknown> | null)[] = [];

  for (const [index, target] of targets.entries()) {
    created.push(
      await createRoutingRow(
        actor,
        input._id,
        fromUnitId,
        target,
        startSequence + index + 1,
      ),
    );
  }

  const fields: Record<string, unknown> = {};
  const direction = correspondenceDirection(doc);
  let nextStatus = currentStatus;

  if (
    currentStatus === "Registered" &&
    canTransition("Registered", "InProgress", direction)
  ) {
    fields.status = "InProgress";
    nextStatus = "InProgress";
  }

  const routingIds = created
    .map((routing) => normalizeId(routing?._id))
    .filter((id): id is string => id !== null);

  const updated = await commitLifecycleUpdate(
    actor,
    input._id,
    fields,
    "referred",
    {
      routingIds,
      count: routingIds.length,
      ...(input.comment ? { comment: input.comment } : {}),
    },
    input.get,
  );

  if (nextStatus !== currentStatus) {
    await safeNotifyStatusChanged(input._id, currentStatus, nextStatus);
  }

  await runCorrespondenceRulesGuarded(actor, input._id, "on_refer", "referred");
  if (nextStatus !== currentStatus) {
    await runCorrespondenceRulesGuarded(
      actor,
      input._id,
      "on_status_change",
      "status_changed",
    );
  }

  return { correspondence: updated, created };
};

export const referCorrespondence = async (
  actor: CorrespondenceActor,
  input: ReferCorrespondenceInput,
): Promise<Record<string, unknown> | null> => {
  const { correspondence } = await createRoutingRowsForActor(actor, input);
  return correspondence;
};

export const addRouting = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    routing: RoutingTargetInput;
    comment?: string;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const { created } = await createRoutingRowsForActor(actor, {
    _id: input._id,
    routings: [input.routing],
    comment: input.comment,
  });

  const routingId = normalizeId(created[0]?._id);
  if (!routingId) return null;

  const objectId = toObjectId(routingId);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  return await correspondenceRouting.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

const buildRoutingFilter = (
  filter: RoutingFilter = {},
): Record<string, unknown>[] => {
  const conditions: Record<string, unknown>[] = [];

  const relationFilters: [string | undefined, string][] = [
    [filter.correspondenceId, "correspondence._id"],
    [filter.toUserId, "toUser._id"],
    [filter.toUnitId, "toUnit._id"],
    [filter.fromUserId, "fromUser._id"],
  ];

  for (const [id, field] of relationFilters) {
    const objectId = toObjectId(id);
    if (objectId) conditions.push({ [field]: objectId });
  }

  if (filter.status !== undefined) {
    conditions.push({
      status: Array.isArray(filter.status)
        ? { $in: filter.status }
        : filter.status,
    });
  }

  if (filter.action !== undefined) {
    conditions.push({ action: filter.action });
  }

  if (filter.isBlocking !== undefined) {
    conditions.push({ isBlocking: filter.isBlocking });
  }

  return conditions;
};

const addParticipantFilter = (
  actor: CorrespondenceActor,
  conditions: Record<string, unknown>[],
  options: { targetsOnly?: boolean } = {},
): boolean => {
  const { activeRole, user } = actor;

  if (!options.targetsOnly && isScopeBypass(activeRole, user)) return true;

  const userId = toObjectId(user._id);
  const unitIds = userUnitIds(user)
    .map((unitId) => toObjectId(unitId))
    .filter((unitId): unitId is ObjectId => unitId !== null);

  const clauses: Record<string, unknown>[] = [];

  if (userId) {
    clauses.push({ "toUser._id": userId });
    if (!options.targetsOnly) clauses.push({ "fromUser._id": userId });
  }

  if (unitIds.length > 0) {
    clauses.push({ "toUnit._id": { $in: unitIds } });
    if (!options.targetsOnly) {
      clauses.push({ "fromUnit._id": { $in: unitIds } });
    }
  }

  if (clauses.length === 0) return false;

  conditions.push(clauses.length === 1 ? clauses[0] : { $or: clauses });
  return true;
};

const visibleRoutings = async (
  actor: CorrespondenceActor,
  filter: RoutingFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions = buildRoutingFilter(filter);

  if (!addParticipantFilter(actor, conditions)) return [];

  const match = conditions.length === 0
    ? {}
    : conditions.length === 1
    ? conditions[0]
    : { $and: conditions };

  const { correspondenceRouting } = await loadModels();
  const rows = await correspondenceRouting.aggregation({
    pipeline: [
      { $match: match },
      { $sort: { sequence: 1, _id: 1 } },
    ],
  }).toArray();

  const visible: Record<string, unknown>[] = [];
  for (const row of rows) {
    try {
      await assertCanAccessRouting(actor, row);
      visible.push(row);
    } catch {
      // Unreadable correspondence or out-of-scope routing.
    }
  }

  return visible;
};

export const listRoutings = async (
  actor: CorrespondenceActor,
  filter: RoutingFilter = {},
): Promise<Record<string, unknown>[]> => {
  const visible = await visibleRoutings(actor, filter);
  const limit = filter.limit ?? 50;
  const skip = limit * ((filter.page ?? 1) - 1);
  const page = visible.slice(skip, skip + limit);

  if (!filter.get || page.length === 0) return page;

  const ids = page
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const { correspondenceRouting } = await loadModels();

  return await correspondenceRouting.aggregation({
    pipeline: [
      { $match: { _id: { $in: ids } } },
      { $sort: { sequence: 1, _id: 1 } },
    ],
    projection: filter.get,
  }).toArray();
};

export const countRoutings = async (
  actor: CorrespondenceActor,
  filter: RoutingFilter = {},
): Promise<number> => (await visibleRoutings(actor, filter)).length;

export const getMyTasks = async (
  actor: CorrespondenceActor,
  input: MyTasksFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions: Record<string, unknown>[] = [];

  if (!addParticipantFilter(actor, conditions, { targetsOnly: true })) {
    return [];
  }

  if (input.status !== undefined) {
    conditions.push({
      status: Array.isArray(input.status)
        ? { $in: input.status }
        : input.status,
    });
  }

  if (input.action !== undefined) {
    conditions.push({ action: input.action });
  }

  const dueBefore = toDate(input.dueBefore);
  if (dueBefore) {
    conditions.push({ dueDate: { $lte: dueBefore } });
  }

  const match = conditions.length === 0
    ? {}
    : conditions.length === 1
    ? conditions[0]
    : { $and: conditions };

  const { correspondenceRouting } = await loadModels();
  const rows = await correspondenceRouting.aggregation({
    pipeline: [
      { $match: match },
      { $sort: { dueDate: 1, sequence: 1, _id: 1 } },
    ],
  }).toArray();

  const visible: Record<string, unknown>[] = [];
  for (const row of rows) {
    try {
      await assertCanAccessRouting(actor, row);
      visible.push(row);
    } catch {
      // Unreadable correspondence or out-of-scope routing.
    }
  }

  const limit = input.limit ?? 50;
  const skip = limit * ((input.page ?? 1) - 1);

  return visible.slice(skip, skip + limit);
};

export const getRouting = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const routing = await loadRoutingForActor(actor, input._id);
  await assertCanAccessRouting(actor, routing);

  if (!input.get) return routing;

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  return await correspondenceRouting.findOne({
    filters: { _id: objectId },
    projection: input.get,
  });
};

export const updateRouting = async (
  actor: CorrespondenceActor,
  input: UpdateRoutingInput,
): Promise<Record<string, unknown> | null> => {
  const routing = await loadRoutingForActor(actor, input._id);
  await assertCanAccessRouting(actor, routing);

  const updateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined || !ROUTING_MUTABLE_FIELDS.has(key)) continue;
    updateFields[key] = key === "dueDate" ? toDate(value) : value;
  }

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  return await correspondenceRouting.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: { ...updateFields, updatedAt: new Date() },
    },
    projection: input.get,
  });
};

export const removeRouting = async (
  actor: CorrespondenceActor,
  input: { _id: string; hardCascade?: boolean },
): Promise<unknown> => {
  if (!isScopeBypass(actor.activeRole, actor.user)) throwError(FORBIDDEN);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRouting } = await loadModels();
  return await correspondenceRouting.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

const maybeCompleteCorrespondenceFromRouting = async (
  actor: CorrespondenceActor,
  correspondenceId: string,
  excludeRoutingId: string,
): Promise<void> => {
  const correspondenceObjectId = toObjectId(correspondenceId);
  const excludeObjectId = toObjectId(excludeRoutingId);
  if (!correspondenceObjectId || !excludeObjectId) return;

  const { correspondence, correspondenceRouting } = await loadModels();
  const doc = await correspondence.findOne({
    filters: { _id: correspondenceObjectId },
  });

  if (!doc) return;

  const currentStatus = String(doc.status) as CorrespondenceStatus;
  if (
    currentStatus === "Completed" ||
    currentStatus === "Archived" ||
    currentStatus === "Cancelled"
  ) {
    return;
  }

  const blocking = await correspondenceRouting.findOne({
    filters: {
      "correspondence._id": correspondenceObjectId,
      isBlocking: true,
      status: { $in: [...OPEN_ROUTING_STATUSES] },
      _id: { $ne: excludeObjectId },
    },
    projection: { _id: 1 },
  });

  if (blocking) return;

  const direction = correspondenceDirection(doc);
  if (!canTransition(currentStatus, "Completed", direction)) return;

  const now = new Date();
  await correspondence.findOneAndUpdate({
    filter: { _id: correspondenceObjectId },
    update: {
      $set: {
        status: "Completed",
        completedAt: now,
        updatedAt: now,
        lastActionAt: now,
      },
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, "completed", {
          details: { source: "routing" },
        }),
      },
    },
  });

  await safeNotifyStatusChanged(correspondenceId, currentStatus, "Completed");
};

const applyRoutingCompletion = async (
  actor: CorrespondenceActor,
  routing: Record<string, unknown>,
  decision: "approve" | "reject",
  comment?: string,
): Promise<void> => {
  const correspondenceId = routingEmbeddedId(routing.correspondence);
  const routingId = normalizeId(routing._id);
  if (!correspondenceId || !routingId) return;

  if (decision === "approve") {
    if (routing.isBlocking === false) return;

    await maybeCompleteCorrespondenceFromRouting(
      actor,
      correspondenceId,
      routingId,
    );
    return;
  }

  if (routing.isBlocking === false) return;

  const correspondenceObjectId = toObjectId(correspondenceId);
  if (!correspondenceObjectId) return;

  const { correspondence } = await loadModels();
  const doc = await correspondence.findOne({
    filters: { _id: correspondenceObjectId },
  });

  if (!doc) return;

  const currentStatus = String(doc.status) as CorrespondenceStatus;
  const direction = correspondenceDirection(doc);
  const canReject = canTransition(currentStatus, "Rejected", direction);
  const now = new Date();

  await correspondence.findOneAndUpdate({
    filter: { _id: correspondenceObjectId },
    update: {
      ...(canReject
        ? {
          $set: {
            status: "Rejected",
            updatedAt: now,
            lastActionAt: now,
          },
        }
        : { $set: { updatedAt: now, lastActionAt: now } }),
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, "routing_rejected", {
          details: {
            routingId,
            ...(comment ? { comment } : {}),
          },
        }),
      },
    },
  });

  if (canReject) {
    await safeNotifyStatusChanged(correspondenceId, currentStatus, "Rejected");
  }
};

export const decideRouting = async (
  actor: CorrespondenceActor,
  input: DecideRoutingInput,
): Promise<Record<string, unknown> | null> => {
  const routing = await loadRoutingForActor(actor, input._id);
  await assertCanAccessRouting(actor, routing, { decideOnly: true });

  if (!isOpenRoutingStatus(routing.status)) {
    throwError("Routing is not open for a decision");
  }

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const now = new Date();
  const nextStatus = input.decision === "approve" ? "done" : "rejected";

  const { correspondenceRouting } = await loadModels();
  const updated = await correspondenceRouting.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: {
        status: nextStatus,
        decidedAt: now,
        ...(input.decision === "approve" ? { completedAt: now } : {}),
        ...(input.comment !== undefined ? { comment: input.comment } : {}),
        updatedAt: now,
      },
    },
    ...(input.get ? { projection: input.get } : {}),
  });

  await applyRoutingCompletion(
    actor,
    { ...routing, ...(updated ?? {}) },
    input.decision,
    input.comment,
  );

  if (input.get) {
    return await correspondenceRouting.findOne({
      filters: { _id: objectId },
      projection: input.get,
    });
  }

  return updated;
};

export const completeRouting = async (
  actor: CorrespondenceActor,
  input: CompleteRoutingInput,
): Promise<Record<string, unknown> | null> => {
  const routing = await loadRoutingForActor(actor, input._id);
  await assertCanAccessRouting(actor, routing);

  if (!isOpenRoutingStatus(routing.status)) {
    throwError("Routing is not open for completion");
  }

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const now = new Date();
  const { correspondenceRouting } = await loadModels();
  const updated = await correspondenceRouting.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: {
        status: "done",
        completedAt: now,
        ...(input.comment !== undefined ? { comment: input.comment } : {}),
        updatedAt: now,
      },
    },
    ...(input.get ? { projection: input.get } : {}),
  });

  await applyRoutingCompletion(
    actor,
    { ...routing, ...(updated ?? {}) },
    "approve",
    input.comment,
  );

  if (input.get) {
    return await correspondenceRouting.findOne({
      filters: { _id: objectId },
      projection: input.get,
    });
  }

  return updated;
};

export const markRoutingRead = async (
  actor: CorrespondenceActor,
  input: MarkRoutingReadInput,
): Promise<Record<string, unknown> | null> => {
  const routing = await loadRoutingForActor(actor, input._id);
  const correspondenceDoc = await assertCanAccessRouting(actor, routing);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  await applyCorrespondenceReadState(actor, correspondenceDoc);

  const now = new Date();
  const currentStatus = String(routing.status);
  const nextStatus = currentStatus === "pending"
    ? "in_progress"
    : currentStatus;

  const { correspondenceRouting } = await loadModels();
  await correspondenceRouting.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: {
        readAt: now,
        ...(nextStatus !== currentStatus ? { status: nextStatus } : {}),
        updatedAt: now,
      },
    },
  });

  if (input.get) {
    return await correspondenceRouting.findOne({
      filters: { _id: objectId },
      projection: input.get,
    });
  }

  return await correspondenceRouting.findOne({ filters: { _id: objectId } });
};

export const markOverdueRoutings = async (now?: Date): Promise<number> => {
  const threshold = now ?? new Date();
  const { correspondenceRouting } = await loadModels();

  const rows = await correspondenceRouting.aggregation({
    pipeline: [
      {
        $match: {
          status: "pending",
          dueDate: { $ne: null, $lt: threshold },
        },
      },
      { $project: { _id: 1 } },
    ],
  }).toArray();

  let updated = 0;
  for (const row of rows) {
    const objectId = toObjectId(row._id);
    if (!objectId) continue;

    const result = await correspondenceRouting.findOneAndUpdate({
      filter: { _id: objectId, status: "pending" },
      update: { $set: { status: "overdue", updatedAt: new Date() } },
    });

    if (result) updated += 1;
  }

  return updated;
};

export type TemplateVariableInput = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  source?: string;
};

const TEMPLATE_MUTABLE_FIELDS = new Set([
  "name",
  "enName",
  "description",
  "subjectTemplate",
  "bodyTemplate",
  "direction",
  "type",
  "defaultPriority",
  "defaultConfidentiality",
  "variables",
  "isActive",
]);

const CATEGORY_MUTABLE_FIELDS = new Set([
  "name",
  "enName",
  "description",
  "keywords",
  "defaultPriority",
  "defaultConfidentiality",
  "isActive",
]);

const buildTemplateVariables = (
  variables: TemplateVariableInput[] | undefined,
): Record<string, unknown>[] =>
  (variables ?? []).map((variable) =>
    stripUndefined({
      key: variable.key,
      label: variable.label,
      type: variable.type ?? "text",
      required: variable.required ?? false,
      defaultValue: variable.defaultValue,
      source: variable.source,
    })
  );

const assertOrganizationExists = async (
  organizationId: string,
): Promise<ObjectId> => {
  const objectId = toObjectId(organizationId);
  if (!objectId) return throwError(FORBIDDEN);

  const { organization } = await loadModels();
  const found = await organization.findOne({
    filters: { _id: objectId },
    projection: { _id: 1 },
  });

  if (!found) throwError(FORBIDDEN);

  return objectId;
};

const canReadOrganization = (
  actor: CorrespondenceActor,
  organizationId: string,
): boolean => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return true;

  if (activeRole.name === "OrgHead") {
    return activeRole.scopeType === "organization" &&
      normalizeId(activeRole.scopeId) === organizationId;
  }

  return userOrganizationIds(user).includes(organizationId);
};

const assertCanReadTemplateCategory = (
  actor: CorrespondenceActor,
  doc: Record<string, unknown> | null | undefined,
): void => {
  if (isScopeBypass(actor.activeRole, actor.user)) return;
  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );

  if (!organizationId || !canReadOrganization(actor, organizationId)) {
    throwError(FORBIDDEN);
  }
};

const assertCanManageTemplates = (
  actor: CorrespondenceActor,
  organizationId: string,
): void => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return;

  if (
    activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    normalizeId(activeRole.scopeId) === organizationId &&
    hasFeature(
      user as unknown as Parameters<typeof hasFeature>[0],
      "canManageCorrespondenceTemplates",
      activeRole,
    )
  ) {
    return;
  }

  throwError(FORBIDDEN);
};

const templateCategoryReadCondition = (
  actor: CorrespondenceActor,
): Record<string, unknown> | null => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return null;

  if (activeRole.name === "OrgHead") {
    const objectId = toObjectId(activeRole.scopeId);
    return {
      "organization._id": objectId ?? { $in: [] },
    };
  }

  const organizationIds = userOrganizationIds(user)
    .map((id) => toObjectId(id))
    .filter((id): id is ObjectId => id !== null);

  return { "organization._id": { $in: organizationIds } };
};

const buildOrganizationSearchCondition = (
  search: string | undefined,
  fields: string[],
): Record<string, unknown> | null => {
  if (!search) return null;

  return {
    $or: fields.map((field) => ({
      [field]: { $regex: search, $options: "i" },
    })),
  };
};

const combineConditions = (
  conditions: Record<string, unknown>[],
): Record<string, unknown> => {
  if (conditions.length === 0) return {};
  if (conditions.length === 1) return conditions[0];
  return { $and: conditions };
};

export const addTemplate = async (
  actor: CorrespondenceActor,
  input: {
    organizationId: string;
    name: string;
    enName?: string;
    description?: string;
    subjectTemplate: string;
    bodyTemplate: string;
    direction: string;
    type?: string;
    defaultPriority?: string;
    defaultConfidentiality?: string;
    variables?: TemplateVariableInput[];
    categoryId?: string;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);
  const organizationObjectId = await assertOrganizationExists(organizationId);

  const createdByObjectId = toObjectId(actor.user._id);
  if (!createdByObjectId) return throwError(FORBIDDEN);

  const models = await loadModels();
  const relations: Record<string, unknown> = {
    organization: {
      _ids: organizationObjectId,
      relatedRelations: { correspondenceTemplates: true },
    },
    createdBy: {
      _ids: createdByObjectId,
      relatedRelations: { createdCorrespondenceTemplates: true },
    },
  };

  const categoryId = normalizeId(input.categoryId);
  if (categoryId) {
    await assertRelationTargetBelongsToOrganization(
      models.correspondenceCategory,
      categoryId,
      organizationId,
    );

    const categoryObjectId = toObjectId(categoryId);
    if (!categoryObjectId) return throwError(FORBIDDEN);

    relations.category = {
      _ids: categoryObjectId,
      relatedRelations: { correspondenceTemplates: true },
    };
  }

  const doc = stripUndefined({
    name: input.name,
    enName: input.enName,
    description: input.description,
    subjectTemplate: input.subjectTemplate,
    bodyTemplate: input.bodyTemplate,
    direction: input.direction,
    type: input.type ?? "letter",
    defaultPriority: input.defaultPriority ?? "Normal",
    defaultConfidentiality: input.defaultConfidentiality ?? "Internal",
    variables: buildTemplateVariables(input.variables),
    isActive: true,
    version: 1,
  });

  const created = await models.correspondenceTemplate.insertOne({
    doc,
    relations,
    ...(input.get ? { projection: input.get } : {}),
  });

  if (input.get || !created?._id) return created;

  return await models.correspondenceTemplate.findOne({
    filters: { _id: created._id },
  });
};

export const getTemplate = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceTemplate } = await loadModels();
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  assertCanReadTemplateCategory(actor, doc);

  if (!input.get) return doc;

  return await correspondenceTemplate.findOne({
    filters: { _id: objectId },
    projection: input.get,
  });
};

const visibleTemplates = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    direction?: string;
    isActive?: boolean;
    categoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const conditions: Record<string, unknown>[] = [];

  const organizationId = normalizeId(filter.organizationId);
  if (organizationId) {
    if (!canReadOrganization(actor, organizationId)) throwError(FORBIDDEN);

    const objectId = toObjectId(organizationId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "organization._id": objectId });
  } else {
    const condition = templateCategoryReadCondition(actor);
    if (condition) conditions.push(condition);
  }

  const searchCondition = buildOrganizationSearchCondition(filter.search, [
    "name",
    "enName",
    "description",
    "subjectTemplate",
    "bodyTemplate",
  ]);
  if (searchCondition) conditions.push(searchCondition);

  if (filter.direction !== undefined) {
    conditions.push({ direction: filter.direction });
  }

  if (filter.isActive !== undefined) {
    conditions.push({ isActive: filter.isActive });
  }

  const categoryId = normalizeId(filter.categoryId);
  if (categoryId) {
    const objectId = toObjectId(categoryId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "category._id": objectId });
  }

  const { correspondenceTemplate } = await loadModels();

  return await correspondenceTemplate.aggregation({
    pipeline: [
      { $match: combineConditions(conditions) },
      { $sort: { createdAt: -1, _id: -1 } },
    ],
  }).toArray();
};

export const listTemplates = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    direction?: string;
    isActive?: boolean;
    categoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const visible = await visibleTemplates(actor, filter);
  const limit = filter.limit ?? 50;
  const skip = limit * ((filter.page ?? 1) - 1);
  const page = visible.slice(skip, skip + limit);

  if (!filter.get || page.length === 0) return page;

  const ids = page
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const { correspondenceTemplate } = await loadModels();

  return await correspondenceTemplate.aggregation({
    pipeline: [
      { $match: { _id: { $in: ids } } },
      { $sort: { createdAt: -1, _id: -1 } },
    ],
    projection: filter.get,
  }).toArray();
};

export const countTemplates = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    direction?: string;
    isActive?: boolean;
    categoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<number> => (await visibleTemplates(actor, filter)).length;

export const updateTemplate = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    fields: Record<string, unknown>;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceTemplate } = await loadModels();
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  const updateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined || !TEMPLATE_MUTABLE_FIELDS.has(key)) continue;

    updateFields[key] = key === "variables"
      ? buildTemplateVariables(value as TemplateVariableInput[])
      : value;
  }

  await correspondenceTemplate.findOneAndUpdate({
    filter: { _id: objectId },
    update: { $set: { ...updateFields, updatedAt: new Date() } },
  });

  return await correspondenceTemplate.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const updateTemplateRelations = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    categoryId?: string | null;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const models = await loadModels();
  const { correspondenceTemplate } = models;
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  if (input.categoryId !== undefined) {
    const categoryId = normalizeId(input.categoryId);

    if (categoryId === null) {
      await correspondenceTemplate.findOneAndUpdate({
        filter: { _id: objectId },
        update: { $unset: { category: "" } },
      });
    } else {
      await assertRelationTargetBelongsToOrganization(
        models.correspondenceCategory,
        categoryId,
        organizationId,
      );

      const categoryObjectId = toObjectId(categoryId);
      if (!categoryObjectId) return throwError(FORBIDDEN);

      await correspondenceTemplate.addRelation({
        filters: { _id: objectId },
        relations: {
          category: {
            _ids: categoryObjectId,
            relatedRelations: { correspondenceTemplates: true },
          },
        },
        replace: true,
      });
    }
  }

  await correspondenceTemplate.findOneAndUpdate({
    filter: { _id: objectId },
    update: { $set: { updatedAt: new Date() } },
  });

  return await correspondenceTemplate.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const removeTemplate = async (
  actor: CorrespondenceActor,
  input: { _id: string; hardCascade?: boolean },
): Promise<unknown> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceTemplate } = await loadModels();
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  return await correspondenceTemplate.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

const renderTemplateText = (
  template: unknown,
  variables: TemplateVariableInput[],
  values: Record<string, string>,
  usedVariables: Set<string>,
): string => {
  if (typeof template !== "string") return "";

  const declared = new Map(
    variables.map((variable) => [variable.key, variable]),
  );

  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey).trim();
    if (!key) return match;

    if (Object.prototype.hasOwnProperty.call(values, key)) {
      const value = values[key];
      if (value !== undefined && value !== null) {
        usedVariables.add(key);
        return String(value);
      }
    }

    const defaultValue = declared.get(key)?.defaultValue;
    if (defaultValue !== undefined && defaultValue !== null) {
      usedVariables.add(key);
      return String(defaultValue);
    }

    return match;
  });
};

export const renderTemplatePreview = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    values?: Record<string, string>;
    get?: Record<string, unknown>;
  },
): Promise<
  { subject: string; body: string; missing: string[]; usedVariables: string[] }
> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceTemplate } = await loadModels();
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  assertCanReadTemplateCategory(actor, doc);

  const values = input.values ?? {};
  const variables = (doc?.variables ?? []) as TemplateVariableInput[];
  const usedVariables = new Set<string>();
  const subject = renderTemplateText(
    doc?.subjectTemplate,
    variables,
    values,
    usedVariables,
  );
  const body = renderTemplateText(
    doc?.bodyTemplate,
    variables,
    values,
    usedVariables,
  );

  const missing: string[] = [];
  for (const variable of variables) {
    if (!variable.required) continue;

    const provided = Object.prototype.hasOwnProperty.call(values, variable.key)
      ? values[variable.key]
      : undefined;
    const defaultValue = variable.defaultValue;

    if (
      (provided === undefined || provided === null) &&
      (defaultValue === undefined || defaultValue === null)
    ) {
      missing.push(variable.key);
    }
  }

  return {
    subject,
    body,
    missing,
    usedVariables: [...usedVariables],
  };
};

export const duplicateTemplate = async (
  actor: CorrespondenceActor,
  input: { _id: string; name?: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const models = await loadModels();
  const { correspondenceTemplate } = models;
  const source = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  if (!source) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (source.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  const organizationObjectId = toObjectId(organizationId);
  const createdByObjectId = toObjectId(actor.user._id);
  if (!organizationObjectId || !createdByObjectId) return throwError(FORBIDDEN);

  const relations: Record<string, unknown> = {
    organization: {
      _ids: organizationObjectId,
      relatedRelations: { correspondenceTemplates: true },
    },
    createdBy: {
      _ids: createdByObjectId,
      relatedRelations: { createdCorrespondenceTemplates: true },
    },
  };

  const categoryId = normalizeId(
    (source.category as { _id?: unknown } | null)?._id,
  );
  if (categoryId) {
    const categoryObjectId = toObjectId(categoryId);
    if (categoryObjectId) {
      relations.category = {
        _ids: categoryObjectId,
        relatedRelations: { correspondenceTemplates: true },
      };
    }
  }

  const doc = stripUndefined({
    name: input.name ?? `${String(source.name)} (Copy)`,
    enName: source.enName,
    description: source.description,
    subjectTemplate: source.subjectTemplate,
    bodyTemplate: source.bodyTemplate,
    direction: source.direction,
    type: source.type,
    defaultPriority: source.defaultPriority,
    defaultConfidentiality: source.defaultConfidentiality,
    variables: source.variables ?? [],
    isActive: false,
    version: 1,
  });

  const created = await correspondenceTemplate.insertOne({
    doc,
    relations,
    ...(input.get ? { projection: input.get } : {}),
  });

  if (input.get || !created?._id) return created;

  return await correspondenceTemplate.findOne({
    filters: { _id: created._id },
  });
};

export const activateTemplate = async (
  actor: CorrespondenceActor,
  input: { _id: string; active?: boolean; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceTemplate } = await loadModels();
  const doc = await correspondenceTemplate.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  await correspondenceTemplate.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: {
        isActive: input.active ?? true,
        updatedAt: new Date(),
      },
    },
  });

  return await correspondenceTemplate.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const addCategory = async (
  actor: CorrespondenceActor,
  input: {
    organizationId: string;
    name: string;
    enName?: string;
    description?: string;
    keywords?: string[];
    defaultPriority?: string;
    defaultConfidentiality?: string;
    parentCategoryId?: string;
    defaultAssigneeUnitId?: string;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);
  const organizationObjectId = await assertOrganizationExists(organizationId);

  const createdByObjectId = toObjectId(actor.user._id);
  if (!createdByObjectId) return throwError(FORBIDDEN);

  const models = await loadModels();
  const relations: Record<string, unknown> = {
    organization: {
      _ids: organizationObjectId,
      relatedRelations: { correspondenceCategories: true },
    },
    createdBy: {
      _ids: createdByObjectId,
      relatedRelations: { createdCorrespondenceCategories: true },
    },
  };

  const parentCategoryId = normalizeId(input.parentCategoryId);
  if (parentCategoryId) {
    await assertRelationTargetBelongsToOrganization(
      models.correspondenceCategory,
      parentCategoryId,
      organizationId,
    );

    const parentObjectId = toObjectId(parentCategoryId);
    if (!parentObjectId) return throwError(FORBIDDEN);

    relations.parentCategory = {
      _ids: parentObjectId,
      relatedRelations: { subCategories: true },
    };
  }

  const defaultAssigneeUnitId = normalizeId(input.defaultAssigneeUnitId);
  if (defaultAssigneeUnitId) {
    await assertUnitsBelongToOrganization(organizationId, [
      defaultAssigneeUnitId,
    ]);

    const unitObjectId = toObjectId(defaultAssigneeUnitId);
    if (!unitObjectId) return throwError(FORBIDDEN);

    relations.defaultAssigneeUnit = {
      _ids: unitObjectId,
      relatedRelations: { defaultCorrespondenceCategories: true },
    };
  }

  const doc = stripUndefined({
    name: input.name,
    enName: input.enName,
    description: input.description,
    keywords: input.keywords ?? [],
    defaultPriority: input.defaultPriority ?? "Normal",
    defaultConfidentiality: input.defaultConfidentiality ?? "Internal",
    isActive: true,
  });

  const created = await models.correspondenceCategory.insertOne({
    doc,
    relations,
    ...(input.get ? { projection: input.get } : {}),
  });

  if (input.get || !created?._id) return created;

  return await models.correspondenceCategory.findOne({
    filters: { _id: created._id },
  });
};

export const getCategory = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceCategory } = await loadModels();
  const doc = await correspondenceCategory.findOne({
    filters: { _id: objectId },
  });

  assertCanReadTemplateCategory(actor, doc);

  if (!input.get) return doc;

  return await correspondenceCategory.findOne({
    filters: { _id: objectId },
    projection: input.get,
  });
};

const visibleCategories = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    isActive?: boolean;
    parentCategoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const conditions: Record<string, unknown>[] = [];

  const organizationId = normalizeId(filter.organizationId);
  if (organizationId) {
    if (!canReadOrganization(actor, organizationId)) throwError(FORBIDDEN);

    const objectId = toObjectId(organizationId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "organization._id": objectId });
  } else {
    const condition = templateCategoryReadCondition(actor);
    if (condition) conditions.push(condition);
  }

  const searchCondition = buildOrganizationSearchCondition(filter.search, [
    "name",
    "enName",
    "description",
  ]);
  if (searchCondition) conditions.push(searchCondition);

  if (filter.isActive !== undefined) {
    conditions.push({ isActive: filter.isActive });
  }

  const parentCategoryId = normalizeId(filter.parentCategoryId);
  if (parentCategoryId) {
    const objectId = toObjectId(parentCategoryId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "parentCategory._id": objectId });
  }

  const { correspondenceCategory } = await loadModels();

  return await correspondenceCategory.aggregation({
    pipeline: [
      { $match: combineConditions(conditions) },
      { $sort: { createdAt: -1, _id: -1 } },
    ],
  }).toArray();
};

export const listCategories = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    isActive?: boolean;
    parentCategoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const visible = await visibleCategories(actor, filter);
  const limit = filter.limit ?? 50;
  const skip = limit * ((filter.page ?? 1) - 1);
  const page = visible.slice(skip, skip + limit);

  if (!filter.get || page.length === 0) return page;

  const ids = page
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const { correspondenceCategory } = await loadModels();

  return await correspondenceCategory.aggregation({
    pipeline: [
      { $match: { _id: { $in: ids } } },
      { $sort: { createdAt: -1, _id: -1 } },
    ],
    projection: filter.get,
  }).toArray();
};

export const countCategories = async (
  actor: CorrespondenceActor,
  filter: {
    organizationId?: string;
    search?: string;
    isActive?: boolean;
    parentCategoryId?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<number> => (await visibleCategories(actor, filter)).length;

export const updateCategory = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    fields: Record<string, unknown>;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceCategory } = await loadModels();
  const doc = await correspondenceCategory.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  const updateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined || !CATEGORY_MUTABLE_FIELDS.has(key)) continue;
    updateFields[key] = value;
  }

  await correspondenceCategory.findOneAndUpdate({
    filter: { _id: objectId },
    update: { $set: { ...updateFields, updatedAt: new Date() } },
  });

  return await correspondenceCategory.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const updateCategoryRelations = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    parentCategoryId?: string | null;
    defaultAssigneeUnitId?: string | null;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const models = await loadModels();
  const { correspondenceCategory } = models;
  const doc = await correspondenceCategory.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  if (input.parentCategoryId !== undefined) {
    const parentCategoryId = normalizeId(input.parentCategoryId);

    if (parentCategoryId === null) {
      await correspondenceCategory.findOneAndUpdate({
        filter: { _id: objectId },
        update: { $unset: { parentCategory: "" } },
      });
    } else {
      if (parentCategoryId === normalizeId(input._id)) {
        throwError("A category cannot be its own parent");
      }

      await assertRelationTargetBelongsToOrganization(
        models.correspondenceCategory,
        parentCategoryId,
        organizationId,
      );

      const parentObjectId = toObjectId(parentCategoryId);
      if (!parentObjectId) return throwError(FORBIDDEN);

      await correspondenceCategory.addRelation({
        filters: { _id: objectId },
        relations: {
          parentCategory: {
            _ids: parentObjectId,
            relatedRelations: { subCategories: true },
          },
        },
        replace: true,
      });
    }
  }

  if (input.defaultAssigneeUnitId !== undefined) {
    const unitId = normalizeId(input.defaultAssigneeUnitId);

    if (unitId === null) {
      await correspondenceCategory.findOneAndUpdate({
        filter: { _id: objectId },
        update: { $unset: { defaultAssigneeUnit: "" } },
      });
    } else {
      await assertUnitsBelongToOrganization(organizationId, [unitId]);

      const unitObjectId = toObjectId(unitId);
      if (!unitObjectId) return throwError(FORBIDDEN);

      await correspondenceCategory.addRelation({
        filters: { _id: objectId },
        relations: {
          defaultAssigneeUnit: {
            _ids: unitObjectId,
            relatedRelations: { defaultCorrespondenceCategories: true },
          },
        },
        replace: true,
      });
    }
  }

  await correspondenceCategory.findOneAndUpdate({
    filter: { _id: objectId },
    update: { $set: { updatedAt: new Date() } },
  });

  return await correspondenceCategory.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const removeCategory = async (
  actor: CorrespondenceActor,
  input: { _id: string; hardCascade?: boolean },
): Promise<unknown> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceCategory } = await loadModels();
  const doc = await correspondenceCategory.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageTemplates(actor, organizationId);

  return await correspondenceCategory.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

const signatureEmbeddedId = (value: unknown): string | null =>
  normalizeId((value as { _id?: unknown } | null)?._id);

const loadSignatureRaw = async (
  id: string,
): Promise<Record<string, unknown>> => {
  const objectId = toObjectId(id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceSignature } = await loadModels();
  const doc = await correspondenceSignature.findOne({
    filters: { _id: objectId },
  });

  if (!doc) return throwError(FORBIDDEN);

  return doc;
};

const loadSignatureCorrespondence = async (
  signature: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  const correspondenceId = signatureEmbeddedId(signature.correspondence);
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  const doc = await correspondence.findOne({ filters: { _id: objectId } });

  if (!doc) return throwError(FORBIDDEN);

  return doc;
};

const signatureReadable = async (
  actor: CorrespondenceActor,
  signature: Record<string, unknown>,
  correspondenceDoc: Record<string, unknown>,
): Promise<boolean> => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return true;

  const userId = normalizeId(user._id);
  if (userId !== null && userId === signatureEmbeddedId(signature.user)) {
    return true;
  }

  if (
    !isCorrespondenceParticipant(
      correspondenceDoc as CorrespondenceScopeDoc,
      userId,
      userUnitIds(user),
    )
  ) {
    return false;
  }

  return await correspondenceConfidentialityMatch(
    activeRole,
    user,
    correspondenceDoc as CorrespondenceScopeDoc,
  );
};

const assertSignatureReadable = async (
  actor: CorrespondenceActor,
  signature: Record<string, unknown>,
  correspondenceDoc: Record<string, unknown>,
): Promise<void> => {
  if (!(await signatureReadable(actor, signature, correspondenceDoc))) {
    throwError(FORBIDDEN);
  }
};

const maxSignatureOrder = async (
  correspondenceId: string,
): Promise<number> => {
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return 0;

  const { correspondenceSignature } = await loadModels();
  const rows = await correspondenceSignature.aggregation({
    pipeline: [
      { $match: { "correspondence._id": objectId } },
      { $sort: { order: -1 } },
      { $limit: 1 },
    ],
  }).toArray();

  return rows.length === 0 ? 0 : Number(rows[0].order) || 0;
};

const assertSignatureActor = async (
  actor: CorrespondenceActor,
  signature: Record<string, unknown>,
  correspondenceDoc: Record<string, unknown>,
): Promise<void> => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return;

  const userId = normalizeId(user._id);
  if (userId === null || userId !== signatureEmbeddedId(signature.user)) {
    throwError(FORBIDDEN);
  }

  if (activeRole.name === "OrgHead" || activeRole.name === "UnitHead") {
    assertCanWriteCorrespondence(
      activeRole,
      user,
      correspondenceDoc as CorrespondenceScopeDoc,
    );
  }

  await assertCorrespondenceConfidentiality(
    activeRole,
    user,
    correspondenceDoc as CorrespondenceScopeDoc,
  );
};

const safeNotifySignatureRequested = async (
  signatureId: string,
): Promise<void> => {
  try {
    await notifySignatureRequested(signatureId);
  } catch {
    // Signature notifications must never fail signature creation.
  }
};

const maybeMoveToPendingSignature = async (
  actor: CorrespondenceActor,
  correspondenceDoc: Record<string, unknown>,
  signatureId: string,
): Promise<void> => {
  const previousStatus = String(correspondenceDoc.status);
  const direction = correspondenceDirection(correspondenceDoc);

  if (
    previousStatus !== "Registered" && previousStatus !== "InProgress"
  ) {
    return;
  }

  if (
    !canTransition(
      previousStatus as CorrespondenceStatus,
      "PendingSignature",
      direction,
    )
  ) {
    return;
  }

  await commitLifecycleUpdate(
    actor,
    normalizeId(correspondenceDoc._id) ?? "",
    { status: "PendingSignature" },
    "signature_requested",
    { signatureId },
  );

  await safeNotifyStatusChanged(
    normalizeId(correspondenceDoc._id) ?? "",
    previousStatus,
    "PendingSignature",
  );
};

export const addSignature = async (
  actor: CorrespondenceActor,
  input: {
    correspondenceId: string;
    userId: string;
    role?: string;
    order?: number;
    unitId?: string;
    comment?: string;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  const correspondenceDoc = await loadCorrespondenceForActor(
    actor,
    input.correspondenceId,
  );

  assertCanWriteCorrespondence(
    actor.activeRole,
    actor.user,
    correspondenceDoc as CorrespondenceScopeDoc,
  );

  const organizationId = correspondenceOrganizationId(correspondenceDoc);
  const correspondenceObjectId = toObjectId(input.correspondenceId);
  if (!correspondenceObjectId) return throwError(FORBIDDEN);

  const userId = normalizeId(input.userId);
  const userObjectId = toObjectId(userId);
  if (!userId || !userObjectId) return throwError(FORBIDDEN);

  await assertUserBelongsToOrganization(userId, organizationId);

  const relations: Record<string, unknown> = {
    correspondence: {
      _ids: correspondenceObjectId,
      relatedRelations: { signatures: true },
    },
    user: {
      _ids: userObjectId,
      relatedRelations: { correspondenceSignatures: true },
    },
  };

  const unitId = normalizeId(input.unitId);
  if (unitId) {
    await assertUnitsBelongToOrganization(organizationId, [unitId]);

    const unitObjectId = toObjectId(unitId);
    if (!unitObjectId) return throwError(FORBIDDEN);

    relations.unit = {
      _ids: unitObjectId,
      relatedRelations: { correspondenceSignatures: true },
    };
  }

  const order = input.order ??
    (await maxSignatureOrder(input.correspondenceId)) + 1;

  const doc = stripUndefined({
    role: input.role ?? "signer",
    status: "pending",
    order,
    comment: input.comment,
  });

  const { correspondenceSignature } = await loadModels();
  const created = await correspondenceSignature.insertOne({
    doc,
    relations,
    ...(input.get ? { projection: input.get } : {}),
  });

  const signatureId = normalizeId(created?._id);
  if (signatureId) {
    await safeNotifySignatureRequested(signatureId);
    await maybeMoveToPendingSignature(actor, correspondenceDoc, signatureId);
  }

  if (input.get || !created?._id) return created;

  return await correspondenceSignature.findOne({
    filters: { _id: created._id },
  });
};

export const getSignature = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const signature = await loadSignatureRaw(input._id);
  const correspondenceDoc = await loadSignatureCorrespondence(signature);

  await assertSignatureReadable(actor, signature, correspondenceDoc);

  if (!input.get) return signature;

  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceSignature } = await loadModels();
  return await correspondenceSignature.findOne({
    filters: { _id: objectId },
    projection: input.get,
  });
};

const visibleSignatures = async (
  actor: CorrespondenceActor,
  filter: {
    correspondenceId?: string;
    status?: string | string[];
    role?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const conditions: Record<string, unknown>[] = [];

  const correspondenceId = normalizeId(filter.correspondenceId);
  if (correspondenceId) {
    const objectId = toObjectId(correspondenceId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "correspondence._id": objectId });
  }

  if (filter.status !== undefined) {
    conditions.push({
      status: Array.isArray(filter.status)
        ? { $in: filter.status }
        : filter.status,
    });
  }

  if (filter.role !== undefined) conditions.push({ role: filter.role });

  const { correspondenceSignature } = await loadModels();
  const rows = await correspondenceSignature.aggregation({
    pipeline: [
      { $match: combineConditions(conditions) },
      { $sort: { order: 1, _id: 1 } },
    ],
  }).toArray();

  const correspondenceCache = new Map<string, Record<string, unknown> | null>();
  const visible: Record<string, unknown>[] = [];

  for (const row of rows) {
    const rowCorrespondenceId = signatureEmbeddedId(row.correspondence);
    if (!rowCorrespondenceId) continue;

    let correspondenceDoc = correspondenceCache.get(rowCorrespondenceId);
    if (correspondenceDoc === undefined) {
      try {
        correspondenceDoc = await loadSignatureCorrespondence(row);
      } catch {
        correspondenceDoc = null;
      }
      correspondenceCache.set(rowCorrespondenceId, correspondenceDoc);
    }

    if (
      correspondenceDoc &&
      await signatureReadable(actor, row, correspondenceDoc)
    ) {
      visible.push(row);
    }
  }

  return visible;
};

export const listSignatures = async (
  actor: CorrespondenceActor,
  filter: {
    correspondenceId?: string;
    status?: string | string[];
    role?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<Record<string, unknown>[]> => {
  const visible = await visibleSignatures(actor, filter);
  const limit = filter.limit ?? 50;
  const skip = limit * ((filter.page ?? 1) - 1);
  const page = visible.slice(skip, skip + limit);

  if (!filter.get || page.length === 0) return page;

  const ids = page
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const { correspondenceSignature } = await loadModels();

  return await correspondenceSignature.aggregation({
    pipeline: [
      { $match: { _id: { $in: ids } } },
      { $sort: { order: 1, _id: 1 } },
    ],
    projection: filter.get,
  }).toArray();
};

export const countSignatures = async (
  actor: CorrespondenceActor,
  filter: {
    correspondenceId?: string;
    status?: string | string[];
    role?: string;
    page?: number;
    limit?: number;
    get?: Record<string, unknown>;
  } = {},
): Promise<number> => (await visibleSignatures(actor, filter)).length;

const signatureHash = async (
  correspondenceId: string,
  content: unknown,
  userId: string,
  signedAt: Date,
): Promise<string> => {
  const input = `${correspondenceId}:${
    String(content ?? "")
  }:${userId}:${signedAt.toISOString()}`;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

const allSignaturesSigned = async (
  correspondenceId: string,
): Promise<boolean> => {
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return false;

  const { correspondenceSignature } = await loadModels();
  const rows = await correspondenceSignature.aggregation({
    pipeline: [{ $match: { "correspondence._id": objectId } }],
  }).toArray();

  return rows.length > 0 && rows.every((row) => row.status === "signed");
};

export const signCorrespondence = async (
  actor: CorrespondenceActor,
  input: { _id: string; comment?: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const signature = await loadSignatureRaw(input._id);
  const correspondenceDoc = await loadSignatureCorrespondence(signature);

  await assertSignatureActor(actor, signature, correspondenceDoc);

  const correspondenceId = normalizeId(correspondenceDoc._id);
  const userId = signatureEmbeddedId(signature.user);
  if (!correspondenceId || !userId) return throwError(FORBIDDEN);

  const now = new Date();
  const hash = await signatureHash(
    correspondenceId,
    correspondenceDoc.content,
    userId,
    now,
  );

  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondence, correspondenceSignature } = await loadModels();
  await correspondenceSignature.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: stripUndefined({
        status: "signed",
        signedAt: now,
        signatureHash: hash,
        comment: input.comment,
        updatedAt: now,
      }),
    },
    projection: input.get,
  });

  const currentStatus = String(correspondenceDoc.status);
  const direction = correspondenceDirection(correspondenceDoc);

  if (
    await allSignaturesSigned(correspondenceId) &&
    canTransition(
      currentStatus as CorrespondenceStatus,
      "Approved",
      direction,
    )
  ) {
    await commitLifecycleUpdate(
      actor,
      correspondenceId,
      { status: "Approved", approvedAt: now },
      "signed",
      { signatureId: input._id },
    );

    await safeNotifyStatusChanged(correspondenceId, currentStatus, "Approved");
  }

  void correspondence;

  return await correspondenceSignature.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const rejectSignature = async (
  actor: CorrespondenceActor,
  input: { _id: string; comment?: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const signature = await loadSignatureRaw(input._id);
  const correspondenceDoc = await loadSignatureCorrespondence(signature);

  await assertSignatureActor(actor, signature, correspondenceDoc);

  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const now = new Date();
  const { correspondenceSignature } = await loadModels();
  await correspondenceSignature.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: stripUndefined({
        status: "rejected",
        comment: input.comment,
        updatedAt: now,
      }),
    },
    projection: input.get,
  });

  const correspondenceId = normalizeId(correspondenceDoc._id);
  const currentStatus = String(correspondenceDoc.status);
  const direction = correspondenceDirection(correspondenceDoc);

  if (
    correspondenceId &&
    canTransition(currentStatus as CorrespondenceStatus, "Rejected", direction)
  ) {
    await commitLifecycleUpdate(
      actor,
      correspondenceId,
      { status: "Rejected" },
      "signature_rejected",
      stripUndefined({
        signatureId: input._id,
        comment: input.comment,
      }),
    );

    await safeNotifyStatusChanged(correspondenceId, currentStatus, "Rejected");
  }

  return await correspondenceSignature.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export type LinkEntityInput = {
  _id: string;
  entityType: string;
  entityId: string;
  relation?: string;
  note?: string;
  get?: Record<string, unknown>;
};

export type GetLinkedContextInput = { _id: string };

export type ClassifyCorrespondenceInput = {
  _id: string;
  force?: boolean;
  get?: Record<string, unknown>;
};

export type SuggestCorrespondenceRoutingInput = {
  _id: string;
  limit?: number;
};

export type CreateDraftPurchasingRequestInput = {
  _id: string;
  wareModelId?: string;
  quantity?: number;
  requestingUnitId?: string;
  get?: Record<string, unknown>;
};

export type AddCorrespondenceLinkInput = {
  correspondenceId: string;
  entityType: string;
  entityId: string;
  relation?: string;
  note?: string;
  get?: Record<string, unknown>;
};

export type CorrespondenceLinkFilter = {
  correspondenceId?: string;
  entityType?: string;
  entityId?: string;
  relation?: string;
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

const relationIdOf = (
  doc: Record<string, unknown> | null | undefined,
  key: string,
): string | null => {
  if (!doc) return null;

  const value = doc[key];
  if (!value || typeof value !== "object") return null;

  return normalizeId((value as Record<string, unknown>)._id);
};

const projectionSelects = (
  projection: Record<string, unknown>,
  key: string,
): boolean =>
  Object.prototype.hasOwnProperty.call(projection, key) &&
  Boolean(projection[key]);

const assertLinkWritableCorrespondence = (
  doc: Record<string, unknown>,
): void => {
  const status = String(doc.status ?? "");

  if (status === "Archived" || status === "Cancelled") {
    throwError("Correspondence is read-only in its current state");
  }
};

const validClassificationValue = <T extends readonly string[]>(
  values: T,
  value: unknown,
): T[number] | undefined => {
  if (typeof value !== "string") return undefined;

  return (values as readonly string[]).includes(value)
    ? value as T[number]
    : undefined;
};

const assertCanUseCorrespondenceAI = (actor: CorrespondenceActor): void => {
  if (!actor.user) return throwError(FORBIDDEN);

  if (
    !hasFeatureForActor(
      actor.activeRole,
      actor.user,
      "canUseCorrespondenceAI",
    )
  ) {
    throwError(FORBIDDEN);
  }
};

const createCorrespondenceLinkRecord = async (
  actor: CorrespondenceActor,
  correspondenceDoc: Record<string, unknown>,
  input: {
    entityType: string;
    entityId: string;
    relation?: string;
    note?: string;
    get?: Record<string, unknown>;
    autoCreated?: boolean;
    snapshot?: Record<string, unknown> | null;
    dedupe?: boolean;
  },
): Promise<Record<string, unknown> | null> => {
  const { correspondenceLink } = await loadModels();
  const correspondenceObjectId = toObjectId(correspondenceDoc._id);
  const createdByObjectId = toObjectId(actor.user._id);

  if (!correspondenceObjectId || !createdByObjectId) throwError(FORBIDDEN);

  const relation = input.relation ?? "reference";

  if (input.dedupe !== false) {
    const existing = await correspondenceLink.findOne({
      filters: {
        "correspondence._id": correspondenceObjectId,
        entityType: input.entityType,
        entityId: input.entityId,
        relation,
      },
    });

    if (existing) {
      if (!input.get) return existing;

      return await correspondenceLink.findOne({
        filters: { _id: existing._id as ObjectId },
        projection: input.get,
      });
    }
  }

  const created = await correspondenceLink.insertOne({
    doc: stripUndefined({
      entityType: input.entityType,
      entityId: input.entityId,
      relation,
      autoCreated: input.autoCreated ?? false,
      note: input.note,
      snapshot: input.snapshot ?? undefined,
    }),
    relations: {
      correspondence: {
        _ids: correspondenceObjectId,
        relatedRelations: { links: true },
      },
      createdBy: {
        _ids: createdByObjectId,
        relatedRelations: { createdCorrespondenceLinks: true },
      },
    },
    ...(input.get ? { projection: input.get } : {}),
  });

  if (!created?._id) return created;

  const createdObjectId = toObjectId(created._id);
  if (!createdObjectId) return created;

  return await correspondenceLink.findOne({
    filters: { _id: createdObjectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const linkEntity = async (
  actor: CorrespondenceActor,
  input: LinkEntityInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);
  assertLinkWritableCorrespondence(doc);

  const entityType = input.entityType as LinkEntityType;
  await assertLinkReadAccess(
    actor.activeRole,
    actor.user,
    entityType,
    input.entityId,
  );

  const snapshot = await snapshotLinkedEntity(entityType, input.entityId);

  return await createCorrespondenceLinkRecord(actor, doc, {
    entityType: input.entityType,
    entityId: input.entityId,
    relation: input.relation,
    note: input.note,
    get: input.get,
    snapshot,
  });
};

export const addCorrespondenceLink = async (
  actor: CorrespondenceActor,
  input: AddCorrespondenceLinkInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input.correspondenceId);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);
  assertLinkWritableCorrespondence(doc);

  const entityType = input.entityType as LinkEntityType;
  await assertLinkReadAccess(
    actor.activeRole,
    actor.user,
    entityType,
    input.entityId,
  );

  const snapshot = await snapshotLinkedEntity(entityType, input.entityId);

  return await createCorrespondenceLinkRecord(actor, doc, {
    entityType: input.entityType,
    entityId: input.entityId,
    relation: input.relation,
    note: input.note,
    get: input.get,
    snapshot,
  });
};

export const getCorrespondenceLink = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceLink } = await loadModels();
  const link = await correspondenceLink.findOne({
    filters: { _id: objectId },
  });

  if (!link) return throwError(FORBIDDEN);

  const correspondenceId = relationIdOf(link, "correspondence");
  if (!correspondenceId) return throwError(FORBIDDEN);

  await loadCorrespondenceForActor(actor, correspondenceId);

  let linkAccessible = true;
  try {
    await assertLinkReadAccess(
      actor.activeRole,
      actor.user,
      String(link.entityType) as LinkEntityType,
      String(link.entityId),
    );
  } catch {
    linkAccessible = false;
  }

  if (!input.get) {
    if (!linkAccessible) delete link.snapshot;

    return link;
  }

  const projection = { ...input.get, entityType: 1, entityId: 1 };
  const projected = await correspondenceLink.findOne({
    filters: { _id: objectId },
    projection,
  });

  if (!projected) return null;

  if (!linkAccessible) delete projected.snapshot;
  if (!projectionSelects(input.get, "entityType")) delete projected.entityType;
  if (!projectionSelects(input.get, "entityId")) delete projected.entityId;

  return projected;
};

const correspondenceLinkConditions = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceLinkFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions: Record<string, unknown>[] = [];

  const correspondenceId = normalizeId(filter.correspondenceId);

  if (correspondenceId) {
    const doc = await loadCorrespondenceForActor(actor, correspondenceId);
    const objectId = toObjectId(doc._id);
    if (!objectId) throwError(FORBIDDEN);

    conditions.push({ "correspondence._id": objectId });
  } else if (!isScopeBypass(actor.activeRole, actor.user)) {
    throwError(FORBIDDEN);
  }

  if (filter.entityType !== undefined) {
    conditions.push({ entityType: filter.entityType });
  }
  if (filter.entityId !== undefined) {
    conditions.push({ entityId: filter.entityId });
  }
  if (filter.relation !== undefined) {
    conditions.push({ relation: filter.relation });
  }

  return conditions;
};

export const listCorrespondenceLinks = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceLinkFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions = await correspondenceLinkConditions(actor, filter);
  const { correspondenceLink } = await loadModels();
  const limitValue = filter.limit ?? 50;
  const limit = Number.isFinite(limitValue)
    ? Math.max(0, Math.floor(limitValue))
    : 50;
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const skip = limit * (page - 1);
  const get = filter.get;
  const projection = get ? { ...get, entityType: 1, entityId: 1 } : undefined;

  const rows = await correspondenceLink.find({
    filters: combineConditions(conditions),
    sort: { _id: -1 },
    skip,
    limit,
    ...(projection ? { projection } : {}),
  }).toArray();

  for (const row of rows) {
    let linkAccessible = true;
    try {
      await assertLinkReadAccess(
        actor.activeRole,
        actor.user,
        String(row.entityType) as LinkEntityType,
        String(row.entityId),
      );
    } catch {
      linkAccessible = false;
    }

    if (!linkAccessible) delete row.snapshot;
    if (get) {
      if (!projectionSelects(get, "entityType")) delete row.entityType;
      if (!projectionSelects(get, "entityId")) delete row.entityId;
    }
  }

  return rows;
};

export const countCorrespondenceLinks = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceLinkFilter = {},
): Promise<number> => {
  const conditions = await correspondenceLinkConditions(actor, filter);
  const { correspondenceLink } = await loadModels();

  return await correspondenceLink.countDocument({
    filter: combineConditions(conditions),
  });
};

export const removeCorrespondenceLink = async (
  actor: CorrespondenceActor,
  input: { _id: string; hardCascade?: boolean },
): Promise<unknown> => {
  if (!isScopeBypass(actor.activeRole, actor.user)) throwError(FORBIDDEN);

  const objectId = toObjectId(input._id);
  if (!objectId) return throwError(FORBIDDEN);

  const { correspondenceLink } = await loadModels();

  return await correspondenceLink.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

export const getLinkedContext = async (
  actor: CorrespondenceActor,
  input: GetLinkedContextInput,
): Promise<{ links: unknown[]; summary: Record<string, unknown> }> => {
  await loadCorrespondenceForActor(actor, input._id);

  return await loadLinkedContext(
    actor.activeRole,
    actor.user,
    input._id,
  ) as { links: unknown[]; summary: Record<string, unknown> };
};

export const classifyCorrespondence = async (
  actor: CorrespondenceActor,
  input: ClassifyCorrespondenceInput,
): Promise<{
  categoryId?: string;
  type?: string;
  priority?: string;
  confidentiality?: string;
  confidence: number;
  keywords: string[];
  entities: { type: string; value: string }[];
  summary?: string;
  applied: boolean;
}> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);
  assertLinkWritableCorrespondence(doc);
  assertCanUseCorrespondenceAI(actor);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  const organizationObjectId = toObjectId(organizationId);
  if (!organizationId || !organizationObjectId) return throwError(FORBIDDEN);

  const { correspondence, correspondenceCategory } = await loadModels();
  const categoryRows = await correspondenceCategory.find({
    filters: {
      "organization._id": organizationObjectId,
      isActive: true,
    },
    projection: { _id: 1, name: 1, keywords: 1 },
  }).toArray();

  const categories = categoryRows
    .map((row) => ({
      _id: normalizeId(row._id) ?? "",
      name: String(row.name ?? ""),
      keywords: Array.isArray(row.keywords)
        ? row.keywords.filter((keyword): keyword is string =>
          typeof keyword === "string"
        )
        : [],
    }))
    .filter((category) => category._id !== "");

  let classification: ClassificationResult;

  try {
    classification = await getCorrespondenceAIProvider().classify({
      subject: String(doc.subject ?? ""),
      content: typeof doc.content === "string" ? doc.content : undefined,
      summary: typeof doc.summary === "string" ? doc.summary : undefined,
      confidentiality: typeof doc.confidentiality === "string"
        ? doc.confidentiality
        : undefined,
      categories,
    });
  } catch {
    return {
      confidence: 0,
      keywords: [],
      entities: [],
      applied: false,
    };
  }

  const keywords = Array.isArray(classification.keywords)
    ? classification.keywords
    : [];
  const entities = Array.isArray(classification.entities)
    ? classification.entities
    : [];
  const confidence = typeof classification.confidence === "number" &&
      Number.isFinite(classification.confidence)
    ? classification.confidence
    : 0;
  const categoryId = normalizeId(classification.categoryId);
  const validType = validClassificationValue(
    correspondence_type_array,
    classification.type,
  );
  const validPriority = validClassificationValue(
    correspondence_priority_array,
    classification.priority,
  );
  const validConfidentiality = validClassificationValue(
    correspondence_confidentiality_array,
    classification.confidentiality,
  );
  const currentType = String(doc.type ?? "letter");
  const currentPriority = String(doc.priority ?? "Normal");
  const hasCategory = relationIdOf(doc, "category") !== null;
  const applied = input.force === true ||
    (!hasCategory && currentType === "letter" && currentPriority === "Normal");

  if (applied) {
    const objectId = toObjectId(doc._id);
    if (!objectId) return throwError(FORBIDDEN);

    const validCategoryId = categoryId &&
        categories.some((category) => category._id === categoryId)
      ? categoryId
      : null;
    const categoryObjectId = toObjectId(validCategoryId);

    if (categoryObjectId) {
      await correspondence.addRelation({
        filters: { _id: objectId },
        relations: {
          category: {
            _ids: categoryObjectId,
            relatedRelations: { correspondences: true },
          },
        },
        replace: true,
      });
    }

    const now = new Date();
    const updateFields: Record<string, unknown> = {
      updatedAt: now,
      lastActionAt: now,
    };

    if (validType) updateFields.type = validType;
    if (validPriority) {
      updateFields.priority = validPriority;
    }

    await correspondence.findOneAndUpdate({
      filter: { _id: objectId },
      update: {
        $set: updateFields,
        $push: {
          history: buildCorrespondenceHistoryEntry(actor, "classified", {
            details: stripUndefined({
              confidence,
              keywords,
              categoryId: validCategoryId ?? undefined,
              type: validType,
              priority: validPriority,
            }),
          }),
        },
      },
    });
  }

  return {
    ...(categoryId ? { categoryId } : {}),
    ...(validType ? { type: validType } : {}),
    ...(validPriority ? { priority: validPriority } : {}),
    ...(validConfidentiality ? { confidentiality: validConfidentiality } : {}),
    confidence,
    keywords,
    entities,
    ...(classification.summary !== undefined
      ? { summary: classification.summary }
      : {}),
    applied,
  };
};

export const suggestCorrespondenceRouting = async (
  actor: CorrespondenceActor,
  input: SuggestCorrespondenceRoutingInput,
): Promise<
  { unitId: string; userId?: string; score: number; reason: string }[]
> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanUseCorrespondenceAI(actor);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  if (!organizationId) return throwError(FORBIDDEN);

  return await suggestRouting({
    correspondence: doc,
    organizationId,
    activeRole: actor.activeRole,
    user: actor.user,
    limit: input.limit,
  });
};

const resolveDraftWareModelId = async (
  correspondenceObjectId: ObjectId,
  inputWareModelId?: string,
): Promise<string | null> => {
  const explicitId = normalizeId(inputWareModelId);
  if (explicitId) return explicitId;

  const { correspondenceLink, purchasingRequest } = await loadModels();
  const wareModelLinks = await correspondenceLink.find({
    filters: {
      "correspondence._id": correspondenceObjectId,
      entityType: "wareModel",
    },
    projection: { entityId: 1, _id: 1 },
    sort: { _id: -1 },
  }).toArray();

  for (const link of wareModelLinks) {
    const entityId = normalizeId(link.entityId);
    if (entityId) return entityId;
  }

  const requestLinks = await correspondenceLink.find({
    filters: {
      "correspondence._id": correspondenceObjectId,
      entityType: "purchasingRequest",
    },
    projection: { entityId: 1, _id: 1 },
    sort: { _id: -1 },
  }).toArray();

  for (const link of requestLinks) {
    const requestObjectId = toObjectId(link.entityId);
    if (!requestObjectId) continue;

    const request = await purchasingRequest.findOne({
      filters: { _id: requestObjectId },
      projection: { wareModel: { _id: 1 } },
    });
    const wareModelId = relationIdOf(request, "wareModel");
    if (wareModelId) return wareModelId;
  }

  return null;
};

export const createDraftPurchasingRequestFromCorrespondence = async (
  actor: CorrespondenceActor,
  input: CreateDraftPurchasingRequestInput,
): Promise<Record<string, unknown> | null> => {
  const doc = await loadCorrespondenceForActor(actor, input._id);

  assertCanWriteCorrespondence(actor.activeRole, actor.user, doc);
  assertLinkWritableCorrespondence(doc);

  if (
    !hasFeatureForActor(
      actor.activeRole,
      actor.user,
      "canRegisterPurchaseRequest",
    )
  ) {
    throwError(FORBIDDEN);
  }

  const correspondenceObjectId = toObjectId(doc._id);
  if (!correspondenceObjectId) return throwError(FORBIDDEN);

  const organizationId = normalizeId(
    (doc.organization as { _id?: unknown } | null)?._id,
  );
  const organizationObjectId = toObjectId(organizationId);
  if (!organizationId || !organizationObjectId) return throwError(FORBIDDEN);

  const wareModelId = await resolveDraftWareModelId(
    correspondenceObjectId,
    input.wareModelId,
  );
  if (!wareModelId) {
    throwError("No ware model is available to create a purchasing request");
    return null;
  }

  const wareModelObjectId = toObjectId(wareModelId);
  if (!wareModelObjectId) return throwError(FORBIDDEN);

  const { correspondence, wareModel, purchasingRequest } = await loadModels();
  const wareModelDoc = await wareModel.findOne({
    filters: { _id: wareModelObjectId },
    projection: {
      _id: 1,
      name: 1,
      wareType: { _id: 1 },
      wareClass: { _id: 1 },
      wareGroup: { _id: 1 },
    },
  });

  if (!wareModelDoc) return throwError(FORBIDDEN);

  await assertWareModelAccess(
    actor.user,
    actor.activeRole,
    wareModelDoc as WareModelRef,
  );

  const requestingUnitId = normalizeId(input.requestingUnitId) ??
    relationIdOf(doc, "ownerUnit") ??
    relationIdOf(doc, "senderUnit");
  if (!requestingUnitId) return throwError(FORBIDDEN);

  await assertUnitsBelongToOrganization(organizationId, [requestingUnitId]);

  const requestingUnitObjectId = toObjectId(requestingUnitId);
  const requesterObjectId = toObjectId(actor.user._id);
  if (!requestingUnitObjectId || !requesterObjectId) {
    return throwError(FORBIDDEN);
  }

  const quantityValue = input.quantity;
  const quantity = typeof quantityValue === "number" &&
      Number.isFinite(quantityValue)
    ? quantityValue
    : 1;
  const now = new Date();

  const created = await purchasingRequest.insertOne({
    doc: {
      title: String(doc.subject ?? ""),
      description: String(doc.summary || doc.content || ""),
      quantity,
      status: "Draft",
      currentStep: 0,
      history: [
        buildCorrespondenceHistoryEntry(actor, "created", {
          details: { correspondenceId: normalizeId(doc._id) ?? undefined },
        }),
      ],
      createdAt: now,
      updatedAt: now,
    },
    relations: {
      requester: {
        _ids: requesterObjectId,
        relatedRelations: { requests: true },
      },
      wareModel: {
        _ids: wareModelObjectId,
        relatedRelations: { purchasingRequests: true },
      },
      requestingUnit: {
        _ids: requestingUnitObjectId,
        relatedRelations: { purchaseRequests: true },
      },
      organization: {
        _ids: organizationObjectId,
        relatedRelations: { purchaseRequests: true },
      },
    },
    ...(input.get ? { projection: input.get } : {}),
  });

  const createdId = normalizeId(created?._id);
  if (!createdId) return created;

  let snapshot: Record<string, unknown> | undefined;
  try {
    snapshot = await snapshotLinkedEntity("purchasingRequest", createdId);
  } catch {
    snapshot = undefined;
  }

  await createCorrespondenceLinkRecord(actor, doc, {
    entityType: "purchasingRequest",
    entityId: createdId,
    relation: "created_from",
    autoCreated: true,
    snapshot,
    dedupe: false,
  });

  await correspondence.findOneAndUpdate({
    filter: { _id: correspondenceObjectId },
    update: {
      $set: { updatedAt: now, lastActionAt: now },
      $push: {
        history: buildCorrespondenceHistoryEntry(actor, "linked", {
          details: {
            entityType: "purchasingRequest",
            entityId: createdId,
            autoCreated: true,
          },
        }),
      },
    },
  });

  const createdObjectId = toObjectId(createdId);
  if (!createdObjectId) return created;

  return await purchasingRequest.findOne({
    filters: { _id: createdObjectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

/* -------------------------------------------------------------------------- */
/* Correspondence rules                                                       */
/* -------------------------------------------------------------------------- */

export type CorrespondenceRuleInput = {
  organizationId: string;
  name: string;
  description?: string;
  isActive?: boolean;
  priority?: number;
  trigger: string;
  conditions?: Record<string, unknown>[];
  actions?: Record<string, unknown>[];
  stopOnMatch?: boolean;
  categoryId?: string;
  get?: Record<string, unknown>;
};

export type CorrespondenceRuleFilter = {
  organizationId?: string;
  trigger?: string;
  isActive?: boolean;
  search?: string;
  categoryId?: string;
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

const RULE_MUTABLE_FIELDS = new Set([
  "name",
  "description",
  "isActive",
  "priority",
  "trigger",
  "conditions",
  "actions",
  "stopOnMatch",
]);

const ruleOrganizationId = (doc: Record<string, unknown>): string | null =>
  normalizeId((doc.organization as { _id?: unknown } | null)?._id);

const assertCanManageCorrespondenceRules = (
  actor: CorrespondenceActor,
  organizationId: string,
): void => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return;

  if (
    activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    normalizeId(activeRole.scopeId) === organizationId &&
    hasFeatureForActor(activeRole, user, "canManageCorrespondenceRules")
  ) {
    return;
  }

  throwError(FORBIDDEN);
};

const loadRuleDoc = async (
  actor: CorrespondenceActor,
  ruleId: string,
): Promise<Record<string, unknown>> => {
  const objectId = toObjectId(ruleId);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRule } = await loadModels();
  const doc = await correspondenceRule.findOne({ filters: { _id: objectId } });
  if (!doc) return throwError(FORBIDDEN);

  const organizationId = ruleOrganizationId(doc);
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageCorrespondenceRules(actor, organizationId);

  return doc;
};

const ruleFilterConditions = (
  actor: CorrespondenceActor,
  filter: CorrespondenceRuleFilter,
): Record<string, unknown>[] => {
  const conditions: Record<string, unknown>[] = [];
  const organizationId = normalizeId(filter.organizationId);

  if (organizationId) {
    assertCanManageCorrespondenceRules(actor, organizationId);
    const objectId = toObjectId(organizationId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "organization._id": objectId });
  } else if (!isScopeBypass(actor.activeRole, actor.user)) {
    if (actor.activeRole.name === "OrgHead") {
      const objectId = toObjectId(actor.activeRole.scopeId);
      conditions.push({ "organization._id": objectId ?? { $in: [] } });
    } else {
      throwError(FORBIDDEN);
    }
  }

  if (filter.trigger !== undefined) {
    conditions.push({ trigger: filter.trigger });
  }
  if (filter.isActive !== undefined) {
    conditions.push({ isActive: filter.isActive });
  }
  if (filter.categoryId !== undefined) {
    const objectId = toObjectId(filter.categoryId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "category._id": objectId });
  }
  if (filter.search) {
    conditions.push({
      $or: [
        { name: { $regex: filter.search, $options: "i" } },
        { description: { $regex: filter.search, $options: "i" } },
      ],
    });
  }

  return conditions;
};

export const addRule = async (
  actor: CorrespondenceActor,
  input: CorrespondenceRuleInput,
): Promise<Record<string, unknown> | null> => {
  const organizationObjectId = await assertOrganizationExists(
    input.organizationId,
  );
  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  assertCanManageCorrespondenceRules(actor, organizationId);

  const categoryId = normalizeId(input.categoryId);
  if (categoryId) {
    const models = await loadModels();
    await assertRelationTargetBelongsToOrganization(
      models.correspondenceCategory,
      categoryId,
      organizationId,
    );
  }

  const relations: Record<string, unknown> = {
    organization: {
      _ids: organizationObjectId,
      relatedRelations: { correspondenceRules: true },
    },
    createdBy: {
      _ids: toObjectId(actor.user._id),
      relatedRelations: { createdCorrespondenceRules: true },
    },
  };

  if (categoryId) {
    relations.category = {
      _ids: toObjectId(categoryId),
      relatedRelations: { correspondenceRules: true },
    };
  }

  const { correspondenceRule } = await loadModels();
  const created = await correspondenceRule.insertOne({
    doc: stripUndefined({
      name: input.name,
      description: input.description,
      isActive: input.isActive ?? true,
      priority: input.priority ?? 100,
      trigger: input.trigger,
      conditions: normalizeRuleConditions(input.conditions),
      actions: normalizeRuleActions(input.actions),
      stopOnMatch: input.stopOnMatch ?? true,
    }),
    relations,
    ...(input.get ? { projection: input.get } : {}),
  });

  if (!created?._id) return created;

  const createdObjectId = toObjectId(created._id);
  if (!createdObjectId) return created;

  return await correspondenceRule.findOne({
    filters: { _id: createdObjectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const getRule = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  await loadRuleDoc(actor, input._id);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRule } = await loadModels();
  return await correspondenceRule.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const listRules = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceRuleFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions = ruleFilterConditions(actor, filter);
  const { correspondenceRule } = await loadModels();
  const limit = Math.min(Math.max(1, Math.floor(filter.limit ?? 50)), 100);
  const page = Math.max(1, Math.floor(filter.page ?? 1));

  return await correspondenceRule.find({
    filters: combineConditions(conditions),
    sort: { priority: 1, _id: 1 },
    skip: limit * (page - 1),
    limit,
    ...(filter.get ? { projection: filter.get } : {}),
  }).toArray();
};

export const countRules = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceRuleFilter = {},
): Promise<number> => {
  const conditions = ruleFilterConditions(actor, filter);
  const { correspondenceRule } = await loadModels();
  return await correspondenceRule.countDocument({
    filter: combineConditions(conditions),
  });
};

export const updateRule = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    fields: Record<string, unknown>;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown> | null> => {
  await loadRuleDoc(actor, input._id);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const updateFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined || !RULE_MUTABLE_FIELDS.has(key)) continue;
    if (key === "conditions") {
      updateFields.conditions = normalizeRuleConditions(value);
    } else if (key === "actions") {
      updateFields.actions = normalizeRuleActions(value);
    } else if (key === "categoryId") {
      continue;
    } else {
      updateFields[key] = value;
    }
  }

  const { correspondenceRule } = await loadModels();
  const now = new Date();
  await correspondenceRule.findOneAndUpdate({
    filter: { _id: objectId },
    update: { $set: { ...updateFields, updatedAt: now } },
  });

  const categoryValue = input.fields?.categoryId;
  if (categoryValue !== undefined) {
    const categoryId = normalizeId(categoryValue);

    if (categoryId) {
      const organizationId = ruleOrganizationId(
        await loadRuleDoc(actor, input._id),
      );
      if (!organizationId) throwError(FORBIDDEN);
      const organizationIdValue = organizationId as string;

      await assertRelationTargetBelongsToOrganization(
        (await loadModels()).correspondenceCategory,
        categoryId,
        organizationIdValue,
      );

      const categoryObjectId = toObjectId(categoryId);
      if (!categoryObjectId) throwError(FORBIDDEN);

      await correspondenceRule.addRelation({
        filters: { _id: objectId },
        relations: {
          category: {
            _ids: categoryObjectId,
            relatedRelations: { correspondenceRules: true },
          },
        },
        replace: true,
      });
    }
  }

  return await correspondenceRule.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const removeRule = async (
  actor: CorrespondenceActor,
  input: { _id: string; hardCascade?: boolean },
): Promise<unknown> => {
  await loadRuleDoc(actor, input._id);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRule } = await loadModels();
  return await correspondenceRule.deleteOne({
    filter: { _id: objectId },
    hardCascade: input.hardCascade || false,
  });
};

export const testRule = async (
  actor: CorrespondenceActor,
  input: {
    _id: string;
    context?: Partial<RuleContext>;
    get?: Record<string, unknown>;
  },
): Promise<{ matched: boolean; ruleId: string }> => {
  const rule = await loadRuleDoc(actor, input._id);
  const organizationId = ruleOrganizationId(rule) ?? "";

  const context = {
    organizationId,
    correspondence: {},
    ...input.context,
  } as RuleContext;

  const result: Record<string, unknown> = {
    matched: evaluateConditions(
      normalizeRuleConditions(rule.conditions),
      context,
    ),
    ruleId: normalizeId(rule._id) ?? "",
  };

  if (!input.get) {
    return result as { matched: boolean; ruleId: string };
  }

  const projection = input.get;
  const inclusion = Object.entries(projection).some(
    ([key, value]) => key !== "_id" && (value === 1 || value === true),
  );

  if (inclusion) {
    const projected: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(projection)) {
      if ((value === 1 || value === true) && key in result) {
        projected[key] = result[key];
      }
    }
    if (projection._id !== 0 && "_id" in result) projected._id = result._id;
    return projected as { matched: boolean; ruleId: string };
  }

  const projected = { ...result };
  for (const [key, value] of Object.entries(projection)) {
    if (value === 0 || value === false) delete projected[key];
  }
  return projected as { matched: boolean; ruleId: string };
};

export const activateRule = async (
  actor: CorrespondenceActor,
  input: { _id: string; active?: boolean; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  await loadRuleDoc(actor, input._id);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceRule } = await loadModels();
  await correspondenceRule.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: {
        isActive: input.active ?? true,
        updatedAt: new Date(),
      },
    },
  });

  return await correspondenceRule.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

/* -------------------------------------------------------------------------- */
/* Correspondence notifications                                               */
/* -------------------------------------------------------------------------- */

export type CorrespondenceNotificationFilter = {
  userId?: string;
  unread?: boolean;
  status?: string | string[];
  channel?: string;
  correspondenceId?: string;
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

const notificationOwnerId = (doc: Record<string, unknown>): string | null =>
  normalizeId((doc.user as { _id?: unknown } | null)?._id);

const canReadNotification = (
  actor: CorrespondenceActor,
  doc: Record<string, unknown>,
): boolean =>
  isScopeBypass(actor.activeRole, actor.user) ||
  notificationOwnerId(doc) === normalizeId(actor.user._id);

const loadNotificationDoc = async (
  actor: CorrespondenceActor,
  notificationId: string,
): Promise<Record<string, unknown>> => {
  const objectId = toObjectId(notificationId);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceNotification } = await loadModels();
  const doc = await correspondenceNotification.findOne({
    filters: { _id: objectId },
  });

  if (!doc || !canReadNotification(actor, doc)) return throwError(FORBIDDEN);

  return doc;
};

const notificationConditions = (
  actor: CorrespondenceActor,
  filter: CorrespondenceNotificationFilter,
): Record<string, unknown>[] => {
  const conditions: Record<string, unknown>[] = [];
  const userId = normalizeId(filter.userId);
  const ownId = normalizeId(actor.user._id);

  const targetUserId = isScopeBypass(actor.activeRole, actor.user) && userId
    ? userId
    : ownId;

  if (!targetUserId) throwError(FORBIDDEN);

  const userObjectId = toObjectId(targetUserId);
  if (!userObjectId) throwError(FORBIDDEN);
  conditions.push({ "user._id": userObjectId });

  if (filter.unread === true) conditions.push({ readAt: { $exists: false } });
  if (filter.unread === false) conditions.push({ readAt: { $exists: true } });

  if (filter.status !== undefined) {
    conditions.push({
      status: Array.isArray(filter.status)
        ? { $in: filter.status }
        : filter.status,
    });
  }

  if (filter.channel !== undefined) {
    conditions.push({ channel: filter.channel });
  }

  if (filter.correspondenceId !== undefined) {
    const objectId = toObjectId(filter.correspondenceId);
    if (!objectId) throwError(FORBIDDEN);
    conditions.push({ "correspondence._id": objectId });
  }

  return conditions;
};

const sanitizeNotification = async (
  actor: CorrespondenceActor,
  doc: Record<string, unknown> | null,
): Promise<Record<string, unknown> | null> => {
  if (!doc) return doc;

  const correspondenceId = normalizeId(
    (doc.correspondence as { _id?: unknown } | null)?._id,
  );
  if (!correspondenceId) return doc;

  try {
    await loadCorrespondenceForActor(actor, correspondenceId);
    return doc;
  } catch {
    const sanitized = { ...doc };
    delete sanitized.correspondence;
    sanitized.title = "Correspondence notification";
    sanitized.body = "This notification is no longer available.";
    return sanitized;
  }
};

export const getNotification = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const doc = await loadNotificationDoc(actor, input._id);

  if (!input.get) return await sanitizeNotification(actor, doc);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceNotification } = await loadModels();
  const projected = await correspondenceNotification.findOne({
    filters: { _id: objectId },
    projection: input.get,
  });

  return await sanitizeNotification(actor, projected ?? doc);
};

export const listNotifications = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceNotificationFilter = {},
): Promise<Record<string, unknown>[]> => {
  const conditions = notificationConditions(actor, filter);
  const limit = Math.min(Math.max(1, Math.floor(filter.limit ?? 50)), 100);
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const { correspondenceNotification } = await loadModels();

  const rows = await correspondenceNotification.find({
    filters: combineConditions(conditions),
    sort: { createdAt: -1, _id: -1 },
    skip: limit * (page - 1),
    limit,
    ...(filter.get ? { projection: filter.get } : {}),
  }).toArray();

  return await Promise.all(
    rows.map((row) => sanitizeNotification(actor, row)),
  ) as Record<string, unknown>[];
};

export const countNotifications = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceNotificationFilter = {},
): Promise<number> => {
  const conditions = notificationConditions(actor, filter);
  const { correspondenceNotification } = await loadModels();
  return await correspondenceNotification.countDocument({
    filter: combineConditions(conditions),
  });
};

export const markNotificationRead = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  const doc = await loadNotificationDoc(actor, input._id);
  const ownerId = notificationOwnerId(doc);

  if (ownerId === null || ownerId !== normalizeId(actor.user._id)) {
    throwError(FORBIDDEN);
  }

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceNotification } = await loadModels();
  const now = new Date();
  await correspondenceNotification.findOneAndUpdate({
    filter: { _id: objectId },
    update: {
      $set: { readAt: now, status: "read", updatedAt: now },
    },
  });

  return await correspondenceNotification.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

export const markAllNotificationsRead = async (
  actor: CorrespondenceActor,
): Promise<number> => {
  const userObjectId = toObjectId(actor.user._id);
  if (!userObjectId) throwError(FORBIDDEN);

  const { correspondenceNotification } = await loadModels();
  const rows = await correspondenceNotification.find({
    filters: {
      "user._id": userObjectId,
      readAt: { $exists: false },
    },
    projection: { _id: 1 },
  }).toArray();

  let updated = 0;
  const now = new Date();
  for (const row of rows) {
    const objectId = toObjectId(row._id);
    if (!objectId) continue;

    const result = await correspondenceNotification.findOneAndUpdate({
      filter: { _id: objectId, readAt: { $exists: false } },
      update: {
        $set: { readAt: now, status: "read", updatedAt: now },
      },
      // Only the id is needed; the row was already read above. Passing a
      // projection also keeps the call cheap on a model with five relations.
      projection: { _id: 1 },
    });

    if (result) updated += 1;
  }

  return updated;
};

export const dispatchCorrespondenceNotification = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown> | null> => {
  if (!isScopeBypass(actor.activeRole, actor.user)) throwError(FORBIDDEN);

  const objectId = toObjectId(input._id);
  if (!objectId) throwError(FORBIDDEN);

  const { correspondenceNotification } = await loadModels();
  const doc = await correspondenceNotification.findOne({
    filters: { _id: objectId },
  });
  if (!doc) throwError(FORBIDDEN);

  await dispatchNotification(input._id);

  return await correspondenceNotification.findOne({
    filters: { _id: objectId },
    ...(input.get ? { projection: input.get } : {}),
  });
};

/* -------------------------------------------------------------------------- */
/* Correspondence views                                                       */
/* -------------------------------------------------------------------------- */

export type CorrespondenceInboxFilter = {
  filter?: "all" | "unread" | "overdue" | "pendingSignature" | "drafts";
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

export type CorrespondenceOutboxFilter = {
  status?: string | string[];
  direction?: string;
  type?: string;
  priority?: string;
  fromDate?: Date | string;
  toDate?: Date | string;
  page?: number;
  limit?: number;
  get?: Record<string, unknown>;
};

export type CorrespondencePagedResult = {
  items: Record<string, unknown>[];
  total: number;
  page: number;
  limit: number;
};

const paginationWindow = (
  page?: number,
  limit?: number,
): { page: number; limit: number; skip: number } => {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit ?? 20)), 100);
  const safePage = Math.max(1, Math.floor(page ?? 1));
  return { page: safePage, limit: safeLimit, skip: safeLimit * (safePage - 1) };
};

const actorUserUnitIds = (actor: CorrespondenceActor): string[] =>
  dedupe(
    (actor.user.units ?? [])
      .map((unit) => normalizeId(unit?._id))
      .filter((id): id is string => id !== null),
  );

const actorRoutingCorrespondenceIds = async (
  actor: CorrespondenceActor,
  status?: string | string[],
): Promise<string[]> => {
  const userId = toObjectId(actor.user._id);
  const unitIds = actorUserUnitIds(actor)
    .map((id) => toObjectId(id))
    .filter((id): id is ObjectId => id !== null);

  if (!userId && unitIds.length === 0) return [];

  const clauses: Record<string, unknown>[] = [];
  if (userId) clauses.push({ "toUser._id": userId });
  if (unitIds.length > 0) clauses.push({ "toUnit._id": { $in: unitIds } });

  const filters: Record<string, unknown> = {
    $or: clauses,
  };
  if (status !== undefined) {
    filters.status = Array.isArray(status) ? { $in: status } : status;
  }

  const { correspondenceRouting } = await loadModels();
  const rows = await correspondenceRouting.find({
    filters,
    projection: { correspondence: { _id: 1 } },
  }).toArray();

  return dedupe(
    rows
      .map((row) => relationIdOf(row, "correspondence"))
      .filter((id): id is string => id !== null),
  );
};

const pendingSignatureCorrespondenceIds = async (
  actor: CorrespondenceActor,
): Promise<string[]> => {
  const userId = toObjectId(actor.user._id);
  if (!userId) return [];

  const { correspondenceSignature } = await loadModels();
  const rows = await correspondenceSignature.find({
    filters: {
      "user._id": userId,
      status: "pending",
    },
    projection: { correspondence: { _id: 1 } },
  }).toArray();

  return dedupe(
    rows
      .map((row) => relationIdOf(row, "correspondence"))
      .filter((id): id is string => id !== null),
  );
};

const applyProjection = async (
  modelName: string,
  rows: Record<string, unknown>[],
  projection?: Record<string, unknown>,
): Promise<Record<string, unknown>[]> => {
  if (!projection || rows.length === 0) return rows;

  const ids = rows
    .map((row) => row._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);
  const models = await loadModels();
  const model = (models as Record<string, DbModel | undefined>)[modelName];
  if (!model) return rows;

  const projected = await model.find({
    filters: { _id: { $in: ids } },
    projection,
  }).toArray();

  const byId = new Map(
    projected.map((row) => [normalizeId(row._id), row]),
  );
  const ordered = rows
    .map((row) => byId.get(normalizeId(row._id)))
    .filter((row): row is Record<string, unknown> => row !== undefined);

  return ordered;
};

const pagedCorrespondenceResult = async (
  actor: CorrespondenceActor,
  conditions: Record<string, unknown>[],
  window: { page: number; limit: number; skip: number },
  get?: Record<string, unknown>,
): Promise<CorrespondencePagedResult> => {
  const { activeRole, user } = actor;
  const confidentialityAtDb = correspondenceConfidentialityFilterApplicable(
    activeRole,
    user,
  );

  if (confidentialityAtDb) {
    const confidentialityMatch = await correspondenceConfidentialityFilter(
      activeRole,
      user,
      CORRESPONDENCE_CONFIDENTIALITY_LOADERS,
    );
    if (confidentialityMatch !== null) conditions.push(confidentialityMatch);
  }

  const match = combineConditions(conditions);
  const sort = { createdAt: -1, _id: -1 };
  const { correspondence } = await loadModels();

  if (confidentialityAtDb) {
    const [items, counted] = await Promise.all([
      correspondence.aggregation({
        pipeline: [
          { $match: match },
          { $sort: sort },
          { $skip: window.skip },
          { $limit: window.limit },
        ],
      }).toArray(),
      correspondence.aggregation({
        pipeline: [{ $match: match }, { $count: "total" }],
      }).toArray(),
    ]);

    return {
      items: await applyProjection("correspondence", items, get),
      total: Number(counted[0]?.total ?? 0),
      page: window.page,
      limit: window.limit,
    };
  }

  const rows = await correspondence.aggregation({
    pipeline: [{ $match: match }, { $sort: sort }],
  }).toArray();
  const visible = await applyInMemoryConfidentiality(actor, rows);
  const pageRows = visible.slice(window.skip, window.skip + window.limit);

  return {
    items: await applyProjection("correspondence", pageRows, get),
    total: visible.length,
    page: window.page,
    limit: window.limit,
  };
};

export const getCorrespondenceInbox = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceInboxFilter = {},
): Promise<CorrespondencePagedResult> => {
  const { activeRole, user } = actor;
  const mode = filter.filter ?? "all";
  const userId = toObjectId(user._id);
  const unitIds = actorUserUnitIds(actor);
  const unitObjectIds = unitIds
    .map((id) => toObjectId(id))
    .filter((id): id is ObjectId => id !== null);

  const clauses: Record<string, unknown>[] = [];

  if (mode === "drafts") {
    if (userId) {
      clauses.push({ "createdBy._id": userId, status: "Draft" });
    }
  } else if (mode === "overdue") {
    const routingCorrespondenceIds = await actorRoutingCorrespondenceIds(
      actor,
      "overdue",
    );
    const routingObjectIds = routingCorrespondenceIds
      .map((id) => toObjectId(id))
      .filter((id): id is ObjectId => id !== null);
    if (routingObjectIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: Math.max(1, Math.floor(filter.page ?? 1)),
        limit: Math.min(Math.max(1, Math.floor(filter.limit ?? 20)), 100),
      };
    }
    clauses.push({ _id: { $in: routingObjectIds } });
  } else if (mode === "pendingSignature") {
    const signatureIds = await pendingSignatureCorrespondenceIds(actor);
    const signatureObjectIds = signatureIds
      .map((id) => toObjectId(id))
      .filter((id): id is ObjectId => id !== null);
    if (signatureObjectIds.length === 0) {
      return {
        items: [],
        total: 0,
        page: Math.max(1, Math.floor(filter.page ?? 1)),
        limit: Math.min(Math.max(1, Math.floor(filter.limit ?? 20)), 100),
      };
    }
    clauses.push({ _id: { $in: signatureObjectIds } });
  } else {
    if (userId) {
      clauses.push({ "assignedTo._id": userId });
      clauses.push({ "recipients.userId": String(user._id) });
    }
    if (unitObjectIds.length > 0) {
      clauses.push({ "ownerUnit._id": { $in: unitObjectIds } });
      clauses.push({ "recipients.unitId": { $in: unitIds } });
    }

    const routingCorrespondenceIds = await actorRoutingCorrespondenceIds(actor);
    const routingObjectIds = routingCorrespondenceIds
      .map((id) => toObjectId(id))
      .filter((id): id is ObjectId => id !== null);
    if (routingObjectIds.length > 0) {
      clauses.push({ _id: { $in: routingObjectIds } });
    }
  }

  const conditions: Record<string, unknown>[] = [];

  if (clauses.length === 0) {
    return {
      items: [],
      total: 0,
      page: Math.max(1, Math.floor(filter.page ?? 1)),
      limit: Math.min(Math.max(1, Math.floor(filter.limit ?? 20)), 100),
    };
  }

  conditions.push({ $or: clauses });

  if (mode === "unread" && userId) {
    conditions.push({ "readByUsers._id": { $ne: userId } });
  }

  const readMatch = await correspondenceReadMatch(activeRole, user);
  if (readMatch !== null) conditions.push(readMatch);

  return await pagedCorrespondenceResult(
    actor,
    conditions,
    paginationWindow(filter.page, filter.limit),
    filter.get,
  );
};

export const getCorrespondenceOutbox = async (
  actor: CorrespondenceActor,
  filter: CorrespondenceOutboxFilter = {},
): Promise<CorrespondencePagedResult> => {
  const { user } = actor;
  const userId = toObjectId(user._id);
  const unitObjectIds = actorUserUnitIds(actor)
    .map((id) => toObjectId(id))
    .filter((id): id is ObjectId => id !== null);

  const clauses: Record<string, unknown>[] = [];
  if (userId) clauses.push({ "createdBy._id": userId });
  if (unitObjectIds.length > 0) {
    clauses.push({ "senderUnit._id": { $in: unitObjectIds } });
  }

  if (clauses.length === 0) {
    return {
      items: [],
      total: 0,
      page: Math.max(1, Math.floor(filter.page ?? 1)),
      limit: Math.min(Math.max(1, Math.floor(filter.limit ?? 20)), 100),
    };
  }

  const conditions: Record<string, unknown>[] = [{ $or: clauses }];

  if (filter.status !== undefined) {
    conditions.push({
      status: Array.isArray(filter.status)
        ? { $in: filter.status }
        : filter.status,
    });
  }
  for (
    const field of ["direction", "type", "priority"] as const
  ) {
    const value = filter[field];
    if (value) conditions.push({ [field]: value });
  }

  const fromDate = toDate(filter.fromDate);
  const toDateValue = toDate(filter.toDate);
  if (fromDate || toDateValue) {
    conditions.push({
      createdAt: {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDateValue ? { $lte: toDateValue } : {}),
      },
    });
  }

  return await pagedCorrespondenceResult(
    actor,
    conditions,
    paginationWindow(filter.page, filter.limit),
    filter.get,
  );
};

export const getCorrespondenceThread = async (
  actor: CorrespondenceActor,
  input: {
    _id?: string;
    threadKey?: string;
    get?: Record<string, unknown>;
  },
): Promise<Record<string, unknown>[]> => {
  let root: Record<string, unknown>;

  if (input._id) {
    root = await loadCorrespondenceForActor(actor, input._id);
  } else if (input.threadKey) {
    const { correspondence } = await loadModels();
    const readMatch = await correspondenceReadMatch(
      actor.activeRole,
      actor.user,
    );
    const conditions: Record<string, unknown>[] = [
      { threadKey: input.threadKey },
    ];
    if (readMatch !== null) conditions.push(readMatch);

    const found = await correspondence.findOne({
      filters: combineConditions(conditions),
    });
    if (!found?._id) return throwError(FORBIDDEN);

    root = await loadCorrespondenceForActor(actor, String(found._id));
  } else {
    return throwError("A correspondence id or thread key is required");
  }

  const rootObjectId = toObjectId(root._id);
  if (!rootObjectId) throwError(FORBIDDEN);

  const { correspondence } = await loadModels();
  const threadKey = normalizeId(root.threadKey);

  const conditions: Record<string, unknown>[] = threadKey ? [{ threadKey }] : [{
    $or: [
      { _id: rootObjectId },
      { "replyTo._id": rootObjectId },
    ],
  }];
  const readMatch = await correspondenceReadMatch(
    actor.activeRole,
    actor.user,
  );
  if (readMatch !== null) conditions.push(readMatch);

  const rows = await correspondence.find({
    filters: combineConditions(conditions),
  }).toArray();

  const visible: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (
      await correspondenceConfidentialityMatch(
        actor.activeRole,
        actor.user,
        row as Parameters<typeof correspondenceConfidentialityMatch>[2],
        CORRESPONDENCE_CONFIDENTIALITY_LOADERS,
      )
    ) {
      visible.push(row);
    }
  }

  const ordered = visible.sort((left, right) => {
    const leftTime = new Date(String(left.createdAt ?? 0)).getTime();
    const rightTime = new Date(String(right.createdAt ?? 0)).getTime();
    if (leftTime !== rightTime) return leftTime - rightTime;
    return String(left._id).localeCompare(String(right._id));
  });

  return await applyProjection("correspondence", ordered, input.get);
};

export const getCorrespondenceTimeline = async (
  actor: CorrespondenceActor,
  input: { _id: string; get?: Record<string, unknown> },
): Promise<Record<string, unknown>> => {
  const timelineProjection = input.get
    ? { ...input.get, history: 1 }
    : undefined;
  const correspondenceDoc = await loadCorrespondenceForActor(
    actor,
    input._id,
    timelineProjection,
  );
  const correspondenceId = normalizeId(correspondenceDoc._id);
  if (!correspondenceId) throwError(FORBIDDEN);

  const routings = await listRoutings(actor, {
    correspondenceId: correspondenceId ?? undefined,
    limit: 100,
  });
  const signatures = await listSignatures(actor, {
    correspondenceId: correspondenceId ?? undefined,
    limit: 100,
  });
  const links = await listCorrespondenceLinks(actor, {
    correspondenceId: correspondenceId ?? undefined,
    limit: 100,
  });

  const objectId = toObjectId(correspondenceId);
  const { correspondenceNotification } = await loadModels();
  const notificationFilters: Record<string, unknown> = {
    "correspondence._id": objectId,
  };
  if (!isScopeBypass(actor.activeRole, actor.user)) {
    const userId = toObjectId(actor.user._id);
    notificationFilters["user._id"] = userId ?? { $in: [] };
  }

  const notifications = objectId
    ? await correspondenceNotification.find({
      filters: notificationFilters,
      sort: { createdAt: -1, _id: -1 },
      limit: 100,
    }).toArray()
    : [];

  return {
    correspondence: correspondenceDoc,
    history: Array.isArray(correspondenceDoc.history)
      ? correspondenceDoc.history
      : [],
    routings,
    signatures,
    links,
    notifications,
  };
};

const assertCanViewCorrespondenceStats = async (
  actor: CorrespondenceActor,
  organizationId: string,
): Promise<void> => {
  const { activeRole, user } = actor;

  if (isScopeBypass(activeRole, user)) return;

  if (
    activeRole.name === "OrgHead" &&
    activeRole.scopeType === "organization" &&
    normalizeId(activeRole.scopeId) === organizationId &&
    hasFeatureForActor(activeRole, user, "canViewCorrespondenceReports")
  ) {
    return;
  }

  if (
    activeRole.name === "UnitHead" &&
    activeRole.scopeType === "unit" &&
    hasFeatureForActor(activeRole, user, "canViewCorrespondenceReports")
  ) {
    const unitObjectId = toObjectId(activeRole.scopeId);
    if (!unitObjectId) throwError(FORBIDDEN);

    const { unit } = await loadModels();
    const unitDoc = await unit.findOne({
      filters: { _id: unitObjectId },
    });
    const ownerOrganizationId = normalizeId(
      (unitDoc?.organization as { _id?: unknown } | null)?._id,
    );

    if (ownerOrganizationId === organizationId) return;
  }

  throwError(FORBIDDEN);
};

const incrementCount = (
  bucket: Record<string, number>,
  key: unknown,
): void => {
  const name = String(key ?? "");
  bucket[name] = (bucket[name] ?? 0) + 1;
};

export const getCorrespondenceStats = async (
  actor: CorrespondenceActor,
  input: {
    organizationId: string;
    fromDate?: Date | string;
    toDate?: Date | string;
  },
): Promise<{
  total: number;
  byStatus: Record<string, number>;
  byDirection: Record<string, number>;
  byType: Record<string, number>;
  byPriority: Record<string, number>;
  byConfidentiality: Record<string, number>;
  overdue: number;
  averageResolutionHours: number;
}> => {
  const { activeRole, user } = actor;
  const organizationId = normalizeId(input.organizationId);
  const organizationObjectId = toObjectId(organizationId);
  if (!organizationId || !organizationObjectId) return throwError(FORBIDDEN);

  await assertCanViewCorrespondenceStats(actor, organizationId);

  const conditions: Record<string, unknown>[] = [
    { "organization._id": organizationObjectId },
  ];

  const readMatch = await correspondenceReadMatch(activeRole, user);
  if (readMatch !== null) conditions.push(readMatch);

  const confidentialityAtDb = correspondenceConfidentialityFilterApplicable(
    activeRole,
    user,
  );
  if (confidentialityAtDb) {
    const confidentialityMatch = await correspondenceConfidentialityFilter(
      activeRole,
      user,
      CORRESPONDENCE_CONFIDENTIALITY_LOADERS,
    );
    if (confidentialityMatch !== null) conditions.push(confidentialityMatch);
  }

  const fromDate = toDate(input.fromDate);
  const toDateValue = toDate(input.toDate);
  if (fromDate || toDateValue) {
    conditions.push({
      createdAt: {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDateValue ? { $lte: toDateValue } : {}),
      },
    });
  }

  const { correspondence, correspondenceRouting } = await loadModels();
  const rows = await correspondence.aggregation({
    pipeline: [{ $match: combineConditions(conditions) }],
  }).toArray();

  const visible = confidentialityAtDb
    ? rows
    : await applyInMemoryConfidentiality(actor, rows);

  const byStatus: Record<string, number> = {};
  const byDirection: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  const byConfidentiality: Record<string, number> = {};

  let resolutionTotal = 0;
  let resolutionCount = 0;

  for (const row of visible) {
    incrementCount(byStatus, row.status);
    incrementCount(byDirection, row.direction);
    incrementCount(byType, row.type);
    incrementCount(byPriority, row.priority);
    incrementCount(byConfidentiality, row.confidentiality);

    const started = toDate(row.registeredAt) ?? toDate(row.createdAt);
    const finished = toDate(row.completedAt) ?? toDate(row.archivedAt);

    if (started && finished) {
      resolutionTotal += finished.getTime() - started.getTime();
      resolutionCount += 1;
    }
  }

  const ids = visible
    .map((row) => row._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);

  let overdue = 0;
  if (ids.length > 0) {
    overdue = await correspondenceRouting.countDocument({
      filter: {
        "correspondence._id": { $in: ids },
        status: "overdue",
      },
    });
  }

  return {
    total: visible.length,
    byStatus,
    byDirection,
    byType,
    byPriority,
    byConfidentiality,
    overdue,
    averageResolutionHours: resolutionCount === 0
      ? 0
      : Math.round((resolutionTotal / resolutionCount / 3600000) * 100) / 100,
  };
};

export const runCorrespondenceAutomationForActor = async (
  actor: CorrespondenceActor,
  input: {
    organizationId: string;
    dueSoonDays?: number;
    now?: Date;
  },
): Promise<Awaited<ReturnType<typeof runCorrespondenceAutomation>>> => {
  const organizationId = normalizeId(input.organizationId);
  if (!organizationId) return throwError(FORBIDDEN);

  if (!isScopeBypass(actor.activeRole, actor.user)) {
    if (
      actor.activeRole.name !== "OrgHead" ||
      actor.activeRole.scopeType !== "organization" ||
      normalizeId(actor.activeRole.scopeId) !== organizationId
    ) {
      throwError(FORBIDDEN);
    }
  }

  return await runCorrespondenceAutomation({
    organizationId,
    dueSoonDays: input.dueSoonDays,
    now: input.now,
  });
};
