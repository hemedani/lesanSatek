/**
 * Correspondence notification helpers.
 *
 * In-app notifications are the source of truth: they are always persisted and
 * marked `sent`. Email/SMS use no-op adapters that succeed by default. Every
 * helper catches internally so notification failures can never break the
 * primary action that triggered them.
 */
import { ObjectId } from "lesan";
import { isCorrespondenceParticipant } from "../src/correspondence/readScope.ts";

export type CorrespondenceNotificationChannel = "in_app" | "email" | "sms";

export type CreateCorrespondenceNotificationInput = {
  userIds?: string[];
  unitIds?: string[];
  correspondenceId?: string;
  routingId?: string;
  title: string;
  body: string;
  channel?: CorrespondenceNotificationChannel;
  dedupeKey?: string;
  payload?: Record<string, unknown>;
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
};

type DbModels = Record<string, DbModel | undefined>;

export type NotificationAdapter = {
  send: (notification: Doc) => Promise<void>;
};

const noopAdapter: NotificationAdapter = {
  send: async () => {},
};

/**
 * Pluggable delivery adapters. In-app is handled directly by the dispatcher;
 * email/SMS default to no-op success until a real provider is wired in.
 */
export const notificationAdapters: Record<
  Exclude<CorrespondenceNotificationChannel, "in_app">,
  NotificationAdapter
> = {
  email: noopAdapter,
  sms: noopAdapter,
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

const dedupe = (ids: string[]): string[] => [...new Set(ids)];

const dateKey = (date: Date): string => date.toISOString().slice(0, 10);

const isDuplicateKeyError = (error: unknown): boolean => {
  const code = (error as { code?: number } | null)?.code;
  if (code === 11000 || code === 11001) return true;

  const message = (error as { message?: string } | null)?.message ?? "";
  return message.includes("E11000") ||
    message.toLowerCase().includes("duplicate key");
};

const effectiveDedupeKey = (
  dedupeKey: string | undefined,
  userId: string,
): string | undefined => {
  if (!dedupeKey) return undefined;
  if (dedupeKey.endsWith(`:${userId}`)) return dedupeKey;
  return `${dedupeKey}:${userId}`;
};

const resolveUnitHeadIds = async (unitIds: string[]): Promise<string[]> => {
  if (unitIds.length === 0) return [];

  const models = await loadModels();
  const unitModel = models.unit;
  if (!unitModel) return [];

  const heads: string[] = [];
  for (const unitId of dedupe(unitIds)) {
    const objectId = toObjectId(unitId);
    if (!objectId) continue;

    try {
      const unit = await unitModel.findOne({
        filters: { _id: objectId },
        projection: { _id: 1, head: { _id: 1 } },
      });
      const headId = relationId(unit?.head);
      if (headId) heads.push(headId);
    } catch {
      // Missing or deleted units are skipped.
    }
  }

  return heads;
};

const loadUserContext = async (
  userId: string,
): Promise<Doc | null> => {
  const models = await loadModels();
  const userModel = models.user;
  if (!userModel) return null;

  const objectId = toObjectId(userId);
  if (!objectId) return null;

  try {
    return await userModel.findOne({
      filters: { _id: objectId },
      projection: {
        _id: 1,
        organizations: { _id: 1 },
        units: { organization: { _id: 1 } },
      },
    });
  } catch {
    return null;
  }
};

const userBelongsToOrganization = (
  userDoc: Doc | null,
  organizationId: string | null,
): boolean => {
  if (organizationId === null) return true;
  if (!userDoc) return false;

  const organizations = Array.isArray(userDoc.organizations)
    ? userDoc.organizations as Doc[]
    : [];
  if (
    organizations.some((organization) =>
      normalizeId(organization?._id) === organizationId
    )
  ) {
    return true;
  }

  const units = Array.isArray(userDoc.units) ? userDoc.units as Doc[] : [];
  return units.some((unit) =>
    normalizeId((unit.organization as Doc | null | undefined)?._id) ===
      organizationId
  );
};

const resolveRecipients = async (
  input: CreateCorrespondenceNotificationInput,
  correspondence: Doc | null,
): Promise<string[]> => {
  const userIds = (input.userIds ?? [])
    .map((id) => normalizeId(id))
    .filter((id): id is string => id !== null);
  const unitIds = (input.unitIds ?? [])
    .map((id) => normalizeId(id))
    .filter((id): id is string => id !== null);

  const isSecret = correspondence?.confidentiality === "Secret";
  const heads = isSecret ? [] : await resolveUnitHeadIds(unitIds);

  return dedupe([...userIds, ...heads]);
};

const correspondenceOrganizationId = (
  correspondence: Doc | null,
): string | null => {
  if (!correspondence) return null;
  return normalizeId(
    (correspondence.organization as Doc | null | undefined)?._id,
  );
};

const insertNotificationRow = async (
  notificationModel: DbModel,
  input: {
    userId: ObjectId;
    correspondenceId?: ObjectId;
    routingId?: ObjectId;
    channel: CorrespondenceNotificationChannel;
    title: string;
    body: string;
    payload?: Record<string, unknown>;
    dedupeKey?: string;
  },
): Promise<boolean> => {
  if (input.dedupeKey) {
    const existing = await notificationModel.findOne({
      filters: {
        "user._id": input.userId,
        dedupeKey: input.dedupeKey,
      },
      projection: { _id: 1 },
    });
    if (existing) return false;
  }

  const relations: Record<string, unknown> = {
    user: {
      _ids: input.userId,
      relatedRelations: { correspondenceNotifications: true },
    },
  };

  if (input.correspondenceId) {
    relations.correspondence = {
      _ids: input.correspondenceId,
      relatedRelations: { notifications: true },
    };
  }

  if (input.routingId) {
    relations.routing = {
      _ids: input.routingId,
      relatedRelations: { notifications: true },
    };
  }

  const inserted = await notificationModel.insertOne({
    doc: {
      channel: input.channel,
      status: "pending",
      title: input.title,
      body: input.body,
      payload: input.payload,
      ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
    },
    relations,
  });

  if (!inserted?._id) return false;

  try {
    await dispatchNotification(String(inserted._id));
  } catch {
    // Dispatch is best-effort; in-app rows remain readable.
  }

  return true;
};

export const createCorrespondenceNotification = async (
  input: CreateCorrespondenceNotificationInput,
): Promise<number> => {
  let created = 0;

  try {
    const correspondence = await loadCorrespondence(
      input.correspondenceId ?? null,
    );
    const recipients = await resolveRecipients(input, correspondence);
    if (recipients.length === 0) return 0;

    const models = await loadModels();
    const notificationModel = models.correspondenceNotification;
    if (!notificationModel) return 0;

    const requestedChannel = input.channel ?? "in_app";
    const organizationId = correspondenceOrganizationId(correspondence);
    const isSecret = correspondence?.confidentiality === "Secret";
    const correspondenceObjectId = toObjectId(input.correspondenceId);
    const routingObjectId = toObjectId(input.routingId);

    for (const userId of recipients) {
      try {
        const userDoc = await loadUserContext(userId);
        if (!userDoc) continue;

        if (correspondence) {
          if (!userBelongsToOrganization(userDoc, organizationId)) continue;
          if (
            isSecret &&
            !isCorrespondenceParticipant(correspondence, userId)
          ) {
            continue;
          }
        }

        const userObjectId = toObjectId(userId);
        if (!userObjectId) continue;

        const baseDedupeKey = effectiveDedupeKey(input.dedupeKey, userId);

        if (
          await insertNotificationRow(notificationModel, {
            userId: userObjectId,
            correspondenceId: correspondenceObjectId ?? undefined,
            routingId: routingObjectId ?? undefined,
            channel: "in_app",
            title: input.title,
            body: input.body,
            payload: input.payload,
            dedupeKey: baseDedupeKey,
          })
        ) {
          created += 1;
        }

        if (requestedChannel !== "in_app") {
          if (
            await insertNotificationRow(notificationModel, {
              userId: userObjectId,
              correspondenceId: correspondenceObjectId ?? undefined,
              routingId: routingObjectId ?? undefined,
              channel: requestedChannel,
              title: input.title,
              body: input.body,
              payload: input.payload,
              dedupeKey: baseDedupeKey
                ? `${baseDedupeKey}:${requestedChannel}`
                : undefined,
            })
          ) {
            created += 1;
          }
        }
      } catch (error) {
        if (isDuplicateKeyError(error)) continue;
        // Per-recipient failures are swallowed by design.
      }
    }
  } catch {
    return created;
  }

  return created;
};

export const dispatchNotification = async (
  notificationId: string,
): Promise<void> => {
  try {
    const objectId = toObjectId(notificationId);
    if (!objectId) return;

    const models = await loadModels();
    const notificationModel = models.correspondenceNotification;
    if (!notificationModel) return;

    const notification = await notificationModel.findOne({
      filters: { _id: objectId },
    });
    if (!notification) return;

    const now = new Date();
    const channel = String(notification.channel ?? "in_app");

    if (channel === "email" || channel === "sms") {
      const correspondence = await loadCorrespondence(
        relationId(notification.correspondence),
      );

      if (correspondence?.confidentiality === "Secret") {
        await notificationModel.findOneAndUpdate({
          filter: { _id: objectId },
          update: {
            $set: {
              status: "failed",
              error: "External dispatch is disabled for Secret correspondence",
              updatedAt: now,
            },
          },
        });
        return;
      }
    }

    try {
      if (channel === "email" || channel === "sms") {
        await notificationAdapters[channel].send(notification);
      }
    } catch (error) {
      if (channel !== "in_app") {
        await notificationModel.findOneAndUpdate({
          filter: { _id: objectId },
          update: {
            $set: {
              status: "failed",
              error: error instanceof Error ? error.message : String(error),
              updatedAt: now,
            },
          },
        });
        return;
      }
    }

    await notificationModel.findOneAndUpdate({
      filter: { _id: objectId },
      update: {
        $set: { status: "sent", sentAt: now, updatedAt: now },
      },
    });
  } catch {
    // Dispatch must never throw to callers.
  }
};

const loadCorrespondence = async (
  correspondenceId: string | null,
): Promise<Doc | null> => {
  const objectId = toObjectId(correspondenceId);
  if (!objectId) return null;

  try {
    const model = (await loadModels()).correspondence;
    if (!model) return null;
    return await model.findOne({ filters: { _id: objectId } });
  } catch {
    return null;
  }
};

const routingRecipients = async (routing: Doc): Promise<string[]> => {
  const direct = relationId(routing.toUser);
  const headIds = await resolveUnitHeadIds(
    [relationId(routing.toUnit)].filter((id): id is string => id !== null),
  );

  return dedupe([
    ...(direct ? [direct] : []),
    ...headIds,
  ]);
};

export const notifyRoutingCreated = async (
  routingId: string,
): Promise<void> => {
  try {
    const objectId = toObjectId(routingId);
    if (!objectId) return;

    const models = await loadModels();
    const routingModel = models.correspondenceRouting;
    if (!routingModel) return;

    const routing = await routingModel.findOne({
      filters: { _id: objectId },
    });
    if (!routing) return;

    const correspondenceId = relationId(routing.correspondence);
    const correspondence = await loadCorrespondence(correspondenceId);
    const recipients = await routingRecipients(routing);
    if (recipients.length === 0) return;

    const subject = String(correspondence?.subject ?? "Correspondence");
    const action = String(routing.action ?? "refer");

    await createCorrespondenceNotification({
      userIds: recipients,
      correspondenceId: correspondenceId ?? undefined,
      routingId,
      title: `Correspondence routing: ${subject}`,
      body: `A correspondence was routed to you for ${action}.`,
      dedupeKey: `routing:${routingId}`,
      payload: { action, status: routing.status },
    });
  } catch {
    // Never throw.
  }
};

export const notifySignatureRequested = async (
  signatureId: string,
): Promise<void> => {
  try {
    const objectId = toObjectId(signatureId);
    if (!objectId) return;

    const models = await loadModels();
    const signatureModel = models.correspondenceSignature;
    if (!signatureModel) return;

    const signature = await signatureModel.findOne({
      filters: { _id: objectId },
    });
    if (!signature) return;

    const userId = relationId(signature.user);
    if (!userId) return;

    const correspondenceId = relationId(signature.correspondence);
    const correspondence = await loadCorrespondence(correspondenceId);
    const subject = String(correspondence?.subject ?? "Correspondence");

    await createCorrespondenceNotification({
      userIds: [userId],
      correspondenceId: correspondenceId ?? undefined,
      title: `Signature requested: ${subject}`,
      body: "Your signature is requested for this correspondence.",
      dedupeKey: `signature:${signatureId}`,
      payload: { role: signature.role, order: signature.order },
    });
  } catch {
    // Never throw.
  }
};

const collectStatusRecipients = async (
  correspondence: Doc,
): Promise<string[]> => {
  const ids: string[] = [];

  const createdBy = relationId(correspondence.createdBy);
  if (createdBy) ids.push(createdBy);

  const assignedTo = relationId(correspondence.assignedTo);
  if (assignedTo) ids.push(assignedTo);

  const ownerUnitId = relationId(correspondence.ownerUnit);
  if (ownerUnitId) {
    ids.push(...(await resolveUnitHeadIds([ownerUnitId])));
  }

  const recipients = Array.isArray(correspondence.recipients)
    ? correspondence.recipients as Doc[]
    : [];
  const recipientUserIds = recipients
    .map((recipient) => normalizeId(recipient.userId))
    .filter((id): id is string => id !== null);
  const recipientUnitIds = recipients
    .map((recipient) => normalizeId(recipient.unitId))
    .filter((id): id is string => id !== null);

  ids.push(...recipientUserIds);
  ids.push(...(await resolveUnitHeadIds(recipientUnitIds)));

  return dedupe(ids);
};

export const notifyStatusChanged = async (
  correspondenceId: string,
  previousStatus: string,
  nextStatus: string,
): Promise<number> => {
  if (previousStatus === nextStatus) return 0;

  try {
    const correspondence = await loadCorrespondence(correspondenceId);
    if (!correspondence) return 0;

    const recipients = await collectStatusRecipients(correspondence);
    if (recipients.length === 0) return 0;

    const subject = String(correspondence.subject ?? "Correspondence");

    return await createCorrespondenceNotification({
      userIds: recipients,
      correspondenceId,
      title: `Correspondence status: ${nextStatus}`,
      body: `${subject} moved from ${previousStatus} to ${nextStatus}.`,
      dedupeKey: `status:${correspondenceId}:${nextStatus}`,
      payload: { previousStatus, nextStatus },
    });
  } catch {
    return 0;
  }
};

export const notifyOverdue = async (
  routingId: string,
  now: Date = new Date(),
): Promise<number> => {
  try {
    const objectId = toObjectId(routingId);
    if (!objectId) return 0;

    const models = await loadModels();
    const routingModel = models.correspondenceRouting;
    if (!routingModel) return 0;

    const routing = await routingModel.findOne({
      filters: { _id: objectId },
    });
    if (!routing) return 0;

    if (routing.status === "pending" || routing.status === "in_progress") {
      await routingModel.findOneAndUpdate({
        filter: { _id: objectId },
        update: {
          $set: { status: "overdue", updatedAt: now },
        },
      });
    }

    const correspondenceId = relationId(routing.correspondence);
    const correspondence = await loadCorrespondence(correspondenceId);
    const recipients = await routingRecipients(routing);
    if (recipients.length === 0) return 0;

    const subject = String(correspondence?.subject ?? "Correspondence");

    return await createCorrespondenceNotification({
      userIds: recipients,
      correspondenceId: correspondenceId ?? undefined,
      routingId,
      title: `Correspondence overdue: ${subject}`,
      body: "A routed correspondence is past its due date.",
      dedupeKey: `overdue:${routingId}:${dateKey(now)}`,
      payload: { dueDate: routing.dueDate },
    });
  } catch {
    return 0;
  }
};

export const notifyDueSoon = async (
  routingId: string,
  now: Date = new Date(),
): Promise<number> => {
  try {
    const objectId = toObjectId(routingId);
    if (!objectId) return 0;

    const models = await loadModels();
    const routingModel = models.correspondenceRouting;
    if (!routingModel) return 0;

    const routing = await routingModel.findOne({
      filters: { _id: objectId },
    });
    if (!routing) return 0;

    const correspondenceId = relationId(routing.correspondence);
    const correspondence = await loadCorrespondence(correspondenceId);
    const recipients = await routingRecipients(routing);
    if (recipients.length === 0) return 0;

    const subject = String(correspondence?.subject ?? "Correspondence");

    return await createCorrespondenceNotification({
      userIds: recipients,
      correspondenceId: correspondenceId ?? undefined,
      routingId,
      title: `Correspondence due soon: ${subject}`,
      body: "A routed correspondence is approaching its due date.",
      dedupeKey: `due:${routingId}:${dateKey(now)}`,
      payload: { dueDate: routing.dueDate },
    });
  } catch {
    return 0;
  }
};
