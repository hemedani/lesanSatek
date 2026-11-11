import { type ActFn, ObjectId } from "lesan";
import { budgetEncumbrance, budgetLine } from "../../../mod.ts";
import { isScopeBypass } from "../../../utils/authzPolicy.ts";
import {
  checkFinanceUnitAccess,
  financeTargetOfBudgetLine,
} from "../../../utils/checkFinanceUnitAccess.ts";
import { getAuth } from "../../../utils/grantAccess.ts";
import { emitCorrespondenceEvent } from "../../../utils/correspondenceEvents.ts";
import type { CorrespondenceUser } from "../../correspondence/service.ts";

export const addFn: ActFn = async (body) => {
  const { set, get } = body.details;

  const { activeRoleId: _activeRoleId, budgetLineId, createdById, ...rest } =
    set;

  await checkFinanceUnitAccess(
    await financeTargetOfBudgetLine(budgetLineId),
  );

  const { user: authUser, activeRole } = await getAuth();
  const actorId = String((authUser as { _id?: unknown })._id);
  const bypass = isScopeBypass(activeRole, authUser);
  const effectiveCreatedById = bypass
    ? (createdById ? String(createdById) : actorId)
    : actorId;

  const relations: Record<string, unknown> = {};

  relations.budgetLine = {
    _ids: new ObjectId(budgetLineId as string),
    relatedRelations: {
      encumbrances: true,
    },
  };

  if (effectiveCreatedById) {
    relations.createdBy = {
      _ids: new ObjectId(effectiveCreatedById),
      relatedRelations: {
        budgetEncumbrances: true,
      },
    };
  }

  const result = await budgetEncumbrance.insertOne({
    doc: { ...rest, status: "reserved" },
    relations,
    projection: get,
  });

  const amount = rest.amount as number;
  let eventOrganizationId: string | undefined;
  if (amount && budgetLineId) {
    const bl = await budgetLine.findOne({
      filters: { _id: new ObjectId(budgetLineId as string) },
      projection: {
        _id: 1,
        totalEncumbered: 1,
        totalAllocated: 1,
        totalSpent: 1,
        organization: { _id: 1 },
      },
    }) as Record<string, unknown>;

    if (bl) {
      eventOrganizationId =
        (bl.organization as Record<string, unknown> | undefined)
          ?._id?.toString();
      const currentEncumbered = (bl.totalEncumbered as number) || 0;
      const currentAllocated = (bl.totalAllocated as number) || 0;
      const currentSpent = (bl.totalSpent as number) || 0;
      await budgetLine.findOneAndUpdate({
        filter: { _id: new ObjectId(budgetLineId as string) },
        update: {
          $inc: { totalEncumbered: amount },
          $set: {
            remainingBudget: currentAllocated - (currentEncumbered + amount) -
              currentSpent,
            updatedAt: new Date(),
          },
        },
        projection: { _id: 1 },
      });
    }
  }

  if (!eventOrganizationId && budgetLineId) {
    try {
      const budgetLineDoc = await budgetLine.findOne({
        filters: { _id: new ObjectId(budgetLineId as string) },
        projection: { organization: { _id: 1 } },
      }) as Record<string, unknown> | null;
      eventOrganizationId =
        (budgetLineDoc?.organization as Record<string, unknown> | undefined)
          ?._id?.toString();
    } catch {
      // Organization resolution is best-effort.
    }
  }

  try {
    const description = typeof rest.description === "string"
      ? rest.description
      : String(result?._id ?? "Budget encumbrance");
    await emitCorrespondenceEvent({
      event: "budgetEncumbrance.reserved",
      organizationId: eventOrganizationId,
      actorUserId: String(authUser?._id),
      actorUnitId: activeRole.scopeType === "unit"
        ? activeRole.scopeId
        : undefined,
      entityType: "budgetEncumbrance",
      entityId: String(result?._id ?? ""),
      subject: `Budget reserved: ${description}`,
      summary: `Budget encumbrance reserved: ${description}`,
      extra: {
        budgetLineId: budgetLineId ? String(budgetLineId) : undefined,
        budgetEncumbranceId: result?._id ? String(result._id) : undefined,
        amount: Number(rest.amount) || 0,
        status: "reserved",
      },
      actor: {
        activeRole,
        user: authUser as unknown as CorrespondenceUser,
      },
    });
  } catch {
    // Correspondence automation must never break budget reservation.
  }

  return result;
};
