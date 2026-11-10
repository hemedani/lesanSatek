/**
 * Correspondence automation scheduler.
 *
 * Runs due/overdue routing checks and scheduled rules. The function is
 * idempotent for a given `now`: notification dedupe keys prevent duplicates
 * when the scheduler is invoked repeatedly.
 *
 * `unclassified` counts correspondence that still lacks a category or AI
 * classification. It intentionally does not mutate documents — classification
 * needs an actor and the appropriate AI feature, so it stays an explicit
 * `classify` action.
 */
import { ObjectId } from "lesan";
import {
  evaluateCorrespondenceRules,
  type RuleActor,
} from "./correspondenceRules.ts";
import {
  createCorrespondenceNotification,
  notifyDueSoon,
  notifyOverdue,
} from "./correspondenceNotifications.ts";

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
  countDocument: (args: { filter: Record<string, unknown> }) => Promise<number>;
};

type DbModels = Record<string, DbModel | undefined>;

export type AutomationResult = {
  dueSoon: number;
  overdue: number;
  unclassified: number;
  scheduledRules: number;
  notificationsCreated: number;
};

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

const relationId = (value: unknown): string | null => {
  if (!value || typeof value !== "object") return null;
  return normalizeId((value as Doc)._id);
};

const dedupeIds = (ids: string[]): string[] => [...new Set(ids)];

const systemActor = (correspondence: Doc): RuleActor => {
  const createdBy = correspondence.createdBy as Doc | null | undefined;
  const firstName = String(createdBy?.first_name ?? "System");
  const lastName = String(createdBy?.last_name ?? "");

  return {
    activeRole: {
      roleId: "correspondence-scheduler",
      name: "Manager",
    },
    user: {
      _id: createdBy?._id,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      isGhost: false,
    },
  };
};

const isUnclassified = (doc: Doc): boolean => {
  const ai = doc.ai as Doc | null | undefined;
  return !relationId(doc.category) && ai?.processedAt === undefined;
};

const loadOrganizationCorrespondences = async (
  organizationId: string,
): Promise<Doc[]> => {
  const models = await loadModels();
  const correspondence = models.correspondence;
  if (!correspondence) return [];

  const organizationObjectId = toObjectId(organizationId);
  if (!organizationObjectId) return [];

  return await correspondence.find({
    filters: { "organization._id": organizationObjectId },
    projection: {
      _id: 1,
      status: 1,
      subject: 1,
      direction: 1,
      priority: 1,
      confidentiality: 1,
      keywords: 1,
      category: { _id: 1 },
      ai: { processedAt: 1 },
      createdBy: { _id: 1, first_name: 1, last_name: 1 },
    },
  }).toArray();
};

const unitHeadId = async (unitId: string | null): Promise<string | null> => {
  const objectId = toObjectId(unitId);
  if (!objectId) return null;

  const models = await loadModels();
  const unit = models.unit;
  if (!unit) return null;

  try {
    const doc = await unit.findOne({
      filters: { _id: objectId },
      projection: { _id: 1, head: { _id: 1 } },
    });
    return relationId(doc?.head);
  } catch {
    return null;
  }
};

const routingRecipientIds = async (routing: Doc): Promise<string[]> => {
  const ids: string[] = [];
  const direct = relationId(routing.toUser);
  if (direct) ids.push(direct);

  const head = await unitHeadId(relationId(routing.toUnit));
  if (head) ids.push(head);

  return dedupeIds(ids);
};

export const runCorrespondenceAutomation = async (input: {
  organizationId: string;
  now?: Date;
  dueSoonDays?: number;
}): Promise<AutomationResult> => {
  const now = input.now ?? new Date();
  const dueSoonDays = Number.isFinite(input.dueSoonDays)
    ? Math.max(0, Number(input.dueSoonDays))
    : 3;
  const dueSoonLimit = new Date(
    now.getTime() + dueSoonDays * 86400 * 1000,
  );

  const result: AutomationResult = {
    dueSoon: 0,
    overdue: 0,
    unclassified: 0,
    scheduledRules: 0,
    notificationsCreated: 0,
  };

  try {
    const models = await loadModels();
    const routingModel = models.correspondenceRouting;
    const correspondenceModel = models.correspondence;
    if (!routingModel || !correspondenceModel) return result;

    const correspondenceRows = await loadOrganizationCorrespondences(
      input.organizationId,
    );
    const correspondenceIds = correspondenceRows
      .map((row) => toObjectId(row._id))
      .filter((id): id is ObjectId => id !== null);

    if (correspondenceIds.length === 0) return result;

    const correspondenceIdSet = new Set(
      correspondenceIds.map((id) => String(id)),
    );

    const overdueRows = await routingModel.find({
      filters: {
        "correspondence._id": { $in: correspondenceIds },
        status: { $in: ["pending", "in_progress"] },
        isBlocking: true,
        dueDate: { $ne: null, $lt: now },
      },
      projection: { _id: 1, status: 1, dueDate: 1 },
    }).toArray();

    const overdueCorrespondenceIds = new Set<string>();

    for (const row of overdueRows) {
      const objectId = toObjectId(row._id);
      if (!objectId) continue;

      const updated = await routingModel.findOneAndUpdate({
        filter: {
          _id: objectId,
          status: { $in: ["pending", "in_progress"] },
        },
        update: { $set: { status: "overdue", updatedAt: now } },
      });

      if (!updated) continue;

      result.overdue += 1;
      const correspondenceId = relationId(updated.correspondence);
      if (correspondenceId) overdueCorrespondenceIds.add(correspondenceId);

      result.notificationsCreated += await notifyOverdue(
        String(objectId),
        now,
      );
    }

    const dueSoonRows = await routingModel.find({
      filters: {
        "correspondence._id": { $in: correspondenceIds },
        status: "pending",
        isBlocking: true,
        dueDate: { $ne: null, $gte: now, $lte: dueSoonLimit },
      },
      projection: { _id: 1, status: 1, dueDate: 1 },
    }).toArray();

    for (const row of dueSoonRows) {
      const routingId = normalizeId(row._id);
      if (!routingId) continue;

      const created = await notifyDueSoon(routingId, now);
      if (created > 0) {
        result.dueSoon += 1;
        result.notificationsCreated += created;
      }
    }

    const unclassifiedRows = correspondenceRows.filter((row) => {
      const status = String(row.status ?? "");
      if (
        status === "Draft" || status === "Archived" || status === "Cancelled"
      ) {
        return false;
      }
      return isUnclassified(row);
    });

    result.unclassified = unclassifiedRows.length;

    const signatureModel = models.correspondenceSignature;
    const pendingSignatureCorrespondenceIds: string[] = [];

    if (signatureModel) {
      const pendingSignatures = await signatureModel.find({
        filters: {
          "correspondence._id": { $in: correspondenceIds },
          status: "pending",
        },
        projection: { correspondence: { _id: 1 } },
      }).toArray();

      for (const signature of pendingSignatures) {
        const id = relationId(signature.correspondence);
        if (id && correspondenceIdSet.has(id)) {
          pendingSignatureCorrespondenceIds.push(id);
        }
      }
    }

    const candidateIds = dedupeIds([
      ...unclassifiedRows
        .map((row) => normalizeId(row._id))
        .filter((id): id is string => id !== null),
      ...pendingSignatureCorrespondenceIds,
      ...overdueCorrespondenceIds,
    ]);

    for (const candidateId of candidateIds) {
      const objectId = toObjectId(candidateId);
      if (!objectId) continue;

      const correspondence = await correspondenceModel.findOne({
        filters: { _id: objectId },
      });
      if (!correspondence) continue;

      try {
        const evaluation = await evaluateCorrespondenceRules({
          organizationId: input.organizationId,
          trigger: "scheduled",
          context: {
            correspondence,
            organizationId: input.organizationId,
            actorUserId: relationId(correspondence.createdBy) ?? undefined,
            actorUnitId: relationId(correspondence.senderUnit) ??
              relationId(correspondence.ownerUnit) ?? undefined,
          },
          actor: systemActor(correspondence),
        });

        result.scheduledRules += evaluation.matchedRuleIds.length;
      } catch {
        // Scheduled rules must never fail the automation run.
      }
    }
  } catch {
    return result;
  }

  return result;
};

export const dueSoonNotification = async (
  routing: Doc,
  now: Date,
): Promise<number> => {
  const ids = await routingRecipientIds(routing);
  if (ids.length === 0) return 0;

  return await createCorrespondenceNotification({
    userIds: ids,
    correspondenceId: relationId(routing.correspondence) ?? undefined,
    routingId: normalizeId(routing._id) ?? undefined,
    title: "Correspondence due soon",
    body: "A routed correspondence is approaching its due date.",
    dedupeKey: `due:${normalizeId(routing._id)}:${
      now.toISOString().slice(0, 10)
    }`,
  });
};
