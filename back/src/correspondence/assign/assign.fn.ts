import type { ActFn } from "lesan";
import { getAuth } from "../../../utils/grantAccess.ts";
import {
  assignCorrespondence,
  type AssignCorrespondenceInput,
  type CorrespondenceActor,
  type CorrespondenceUser,
} from "../service.ts";

export const assignFn: ActFn = async (body) => {
  const { set, get } = body.details;
  const { activeRole, user } = await getAuth();
  const {
    activeRoleId: _activeRoleId,
    _id,
    ownerUnitId,
    assignedToId,
    comment,
  } = set as Record<string, unknown>;

  const actor: CorrespondenceActor = {
    activeRole,
    user: user as unknown as CorrespondenceUser,
  };

  return await assignCorrespondence(actor, {
    _id: String(_id),
    ownerUnitId: ownerUnitId ? String(ownerUnitId) : undefined,
    assignedToId: assignedToId ? String(assignedToId) : undefined,
    comment: comment as string | undefined,
    get,
  } as AssignCorrespondenceInput);
};
